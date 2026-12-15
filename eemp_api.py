import base64
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
import os
import re
import time
from typing import Any
import uuid

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr
import psycopg

app = FastAPI(title="EEMP Python Service", version="0.4.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://marketing-ye.online",
        "https://www.marketing-ye.online",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

PLATFORM_SLUG = "_platform"
PLATFORM_SUPER_ADMIN_EMAIL = (
    os.environ.get("EEMP_SUPER_ADMIN_EMAIL", "awadh.a.1987@gmail.com").strip().lower()
)
TENANT_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")

VALID_VISITOR_TYPES = {"public_visitor", "client_portal", "tenant_member", "admin"}
VALID_DEVICE_TYPES = {"desktop", "mobile", "tablet"}
VALID_HISTORY_ACTIONS = {
    "create",
    "update",
    "delete",
    "generate",
    "export",
    "backup",
    "restore",
    "auth",
    "share",
}
VALID_HISTORY_SEVERITIES = {"info", "warning", "critical"}

_ops_tables_ready = False


class PriceOfferIn(BaseModel):
    company_name: str
    contact_name: str
    email: EmailStr
    whatsapp: str = ""
    tenant_slug: str | None = None
    currency: str = "USD"
    notes: str = ""


def get_db_url() -> str:
    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        raise HTTPException(status_code=500, detail="DATABASE_URL not configured")
    return db_url


def get_production_domain() -> str:
    return os.environ.get("EEMP_PRODUCTION_DOMAIN", "marketing-ye.online")


def normalize_tenant_slug(raw: str | None) -> str:
    if raw is None:
        return PLATFORM_SLUG
    cleaned = raw.strip().lower()
    if not cleaned or cleaned == "eemp":
        return PLATFORM_SLUG
    if cleaned == PLATFORM_SLUG:
        return PLATFORM_SLUG
    if not TENANT_SLUG_RE.match(cleaned):
        raise HTTPException(status_code=400, detail="Invalid tenant_slug")
    return cleaned


def _extract_bearer_token(request: Request) -> str | None:
    auth_header = (request.headers.get("Authorization") or "").strip()
    if not auth_header:
        return None
    parts = auth_header.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    return token or None


def _decode_jwt_payload_unverified(token: str) -> dict[str, Any] | None:
    parts = token.split(".")
    if len(parts) != 3:
        return None
    try:
        payload_b64 = parts[1]
        padding = "=" * (-len(payload_b64) % 4)
        decoded = base64.urlsafe_b64decode(payload_b64 + padding)
        parsed = json.loads(decoded.decode("utf-8"))
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


def get_verified_admin_email(request: Request) -> str | None:
    raw = (request.headers.get("X-Admin-Email") or "").strip().lower()
    if raw and raw == PLATFORM_SUPER_ADMIN_EMAIL:
        return raw
    return None


def is_super_admin_scope(request: Request, scope: str | None = None) -> bool:
    q_scope = (scope or "").strip().lower()
    h_scope = (request.headers.get("X-Eemp-Scope") or "").strip().lower()
    requested_super_admin = q_scope == "super_admin" or h_scope == "super_admin"
    return requested_super_admin and get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL


def require_authenticated_scope(
    request: Request,
    tenant_slug: str | None = None,
    scope: str | None = None,
    allow_all: bool = True,
) -> str:
    token = _extract_bearer_token(request)
    if not token:
        raise HTTPException(status_code=401, detail="Authentication required")

    jwt_payload = _decode_jwt_payload_unverified(token)
    if jwt_payload is not None:
        exp = jwt_payload.get("exp")
        if isinstance(exp, (int, float)) and exp < int(time.time()):
            raise HTTPException(status_code=401, detail="Authentication token expired")
        firebase_claim = jwt_payload.get("firebase")
        if (
            isinstance(firebase_claim, dict)
            and firebase_claim.get("sign_in_provider") == "anonymous"
        ):
            raise HTTPException(status_code=401, detail="Anonymous sessions are not permitted")

    # 1. Super-admin path
    admin_email = get_verified_admin_email(request)
    if admin_email == PLATFORM_SUPER_ADMIN_EMAIL:
        if jwt_payload is not None:
            jwt_email = jwt_payload.get("email")
            if isinstance(jwt_email, str) and jwt_email.strip().lower() != PLATFORM_SUPER_ADMIN_EMAIL:
                raise HTTPException(status_code=403, detail="Token email does not match super-admin identity")
        resolved = resolve_read_tenant_scope(request, tenant_slug, scope)
        if not allow_all and resolved == "all":
            return PLATFORM_SLUG
        return resolved

    # 2. Tenant-bound user path
    raw_auth_slug = (request.headers.get("X-Tenant-Auth-Slug") or "").strip().lower()
    client_email = (request.headers.get("X-Client-Email") or "").strip().lower()
    if not raw_auth_slug or not client_email:
        raise HTTPException(status_code=401, detail="Valid tenant or admin authentication required")

    if raw_auth_slug in ("all", PLATFORM_SLUG, "eemp"):
        raise HTTPException(status_code=403, detail="Invalid tenant binding")

    auth_tenant_slug = normalize_tenant_slug(raw_auth_slug)

    if jwt_payload is not None:
        jwt_email = jwt_payload.get("email")
        if isinstance(jwt_email, str) and jwt_email.strip().lower() != client_email:
            raise HTTPException(status_code=403, detail="Token email does not match tenant user identity")

    raw_requested = (
        tenant_slug
        if (tenant_slug is not None and tenant_slug.strip())
        else request.headers.get("X-Tenant-Slug")
    )
    if raw_requested is not None and raw_requested.strip():
        cleaned_req = raw_requested.strip().lower()
        if cleaned_req == "all":
            raise HTTPException(status_code=403, detail="Cross-tenant access denied")
        req_norm = normalize_tenant_slug(cleaned_req)
        if req_norm != auth_tenant_slug:
            raise HTTPException(status_code=403, detail="Cross-tenant access denied")

    return auth_tenant_slug


def resolve_read_tenant_scope(
    request: Request,
    tenant_slug: str | None = None,
    scope: str | None = None,
) -> str:
    raw = tenant_slug if (tenant_slug is not None and tenant_slug.strip()) else request.headers.get("X-Tenant-Slug")
    if raw is None or not raw.strip():
        return PLATFORM_SLUG
    cleaned = raw.strip().lower()
    if cleaned == "all":
        if is_super_admin_scope(request, scope):
            return "all"
        return PLATFORM_SLUG
    return normalize_tenant_slug(cleaned)


def resolve_write_tenant_scope(
    request: Request,
    body_slug: str | None = None,
) -> str:
    raw = body_slug if (body_slug is not None and body_slug.strip()) else request.headers.get("X-Tenant-Slug")
    if raw is None or not raw.strip():
        return PLATFORM_SLUG
    cleaned = raw.strip().lower()
    if cleaned == "all":
        return PLATFORM_SLUG
    return normalize_tenant_slug(cleaned)


def ensure_ops_tables(conn: psycopg.Connection[Any]) -> None:
    global _ops_tables_ready
    if _ops_tables_ready:
        return
    with conn.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(88421001);")
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.visitor_events (
                id SERIAL PRIMARY KEY,
                tenant_slug TEXT NOT NULL DEFAULT '_platform',
                session_id TEXT NOT NULL,
                page_view TEXT NOT NULL,
                visitor_type TEXT NOT NULL DEFAULT 'public_visitor',
                device_type TEXT NOT NULL DEFAULT 'desktop',
                country TEXT NOT NULL DEFAULT 'Yemen',
                city TEXT NOT NULL DEFAULT 'Sana''a',
                referrer TEXT NOT NULL DEFAULT 'direct',
                locale TEXT NOT NULL DEFAULT 'en',
                duration_sec INTEGER NOT NULL DEFAULT 35,
                converted BOOLEAN NOT NULL DEFAULT FALSE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.history_records (
                id SERIAL PRIMARY KEY,
                record_code TEXT NOT NULL,
                tenant_slug TEXT NOT NULL DEFAULT '_platform',
                module TEXT NOT NULL DEFAULT 'workspace',
                action_type TEXT NOT NULL DEFAULT 'update',
                entity_type TEXT NOT NULL DEFAULT 'workspace',
                entity_id TEXT NOT NULL DEFAULT '',
                title TEXT NOT NULL DEFAULT '',
                summary TEXT NOT NULL DEFAULT '',
                actor_name TEXT NOT NULL DEFAULT 'System',
                actor_email TEXT NOT NULL DEFAULT '',
                actor_role TEXT NOT NULL DEFAULT 'admin',
                severity TEXT NOT NULL DEFAULT 'info',
                snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_visitor_events_tenant_slug ON eemp.visitor_events (tenant_slug, created_at DESC);"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_history_records_tenant_slug ON eemp.history_records (tenant_slug, created_at DESC);"
        )
    conn.commit()
    _ops_tables_ready = True


@app.on_event("startup")
def startup_init_tables() -> None:
    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        return
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
    except Exception:
        # Will retry lazily on first ops request
        pass


async def parse_optional_json(request: Request) -> dict[str, Any]:
    raw = await request.body()
    if not raw or not raw.strip():
        return {}
    try:
        parsed = json.loads(raw.decode("utf-8"))
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def _clean_str(value: Any, default: str, max_len: int = 120) -> str:
    if isinstance(value, str):
        cleaned = value.strip()
        if cleaned:
            return cleaned[:max_len]
    return default


def _build_breakdown(counter: Counter[str], total: int, limit: int = 10) -> list[dict[str, Any]]:
    if total <= 0:
        return []
    return [
        {
            "label": label,
            "count": count,
            "percent": round((count / total) * 100.0, 1),
        }
        for label, count in counter.most_common(limit)
    ]


def _serialize_offer(r: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "id": r[0],
        "company_name": r[1],
        "contact_name": r[2],
        "email": r[3],
        "whatsapp": r[4],
        "tenant_slug": r[5],
        "currency": r[6],
        "notes": r[7],
        "created_at": r[8].isoformat(),
    }


def _serialize_visitor_event(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "id": row[0],
        "tenantSlug": row[1],
        "sessionId": row[2],
        "pageView": row[3],
        "visitorType": row[4],
        "deviceType": row[5],
        "country": row[6],
        "city": row[7],
        "referrer": row[8],
        "locale": "ar" if row[9] == "ar" else "en",
        "durationSec": int(row[10] or 0),
        "converted": bool(row[11]),
        "createdAt": row[12].isoformat(),
    }


def _serialize_history_record(row: tuple[Any, ...]) -> dict[str, Any]:
    snap = row[13]
    if isinstance(snap, str):
        try:
            snap = json.loads(snap)
        except Exception:
            snap = {}
    if not isinstance(snap, dict):
        snap = {}
    return {
        "id": row[0],
        "recordCode": row[1],
        "tenantSlug": row[2],
        "module": row[3],
        "actionType": row[4],
        "entityType": row[5],
        "entityId": row[6],
        "title": row[7],
        "summary": row[8],
        "actorName": row[9],
        "actorEmail": row[10],
        "actorRole": row[11],
        "severity": row[12],
        "snapshot": snap,
        "createdAt": row[14].isoformat(),
    }


@app.get("/")
def root():
    return {
        "service": "EEMP Isolated Python API",
        "status": "running",
        "domain": get_production_domain(),
        "isolation": "strict_tenant_slug",
        "endpoints": [
            "/health",
            "/api/eemp/studio-meta",
            "/api/eemp/offers",
            "/api/eemp/offers/{offer_id}",
            "/api/ops/analytics/track",
            "/api/ops/overview",
            "/api/ops/history",
            "/api/commerce/snapshot",
            "/api/platform/overview",
            "/api/deals/overview",
            "/api/e2e/overview",
            "/api/direct/overview",
            "/api/id-engine/registry",
            "/api/admin-auth/status",
            "/docs",
        ],
    }


@app.get("/health")
def health():
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT current_database(), current_user, current_schema();")
                db, user, schema = cur.fetchone()
        return {"status": "ok", "database": db, "user": user, "schema": schema}
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"DB connection failed: {exc}") from exc


@app.get("/api/eemp/studio-meta")
def studio_meta():
    return {
        "brand": "EEMP",
        "domain": get_production_domain(),
        "currencies": ["USD", "SAR", "AED", "YER"],
        "studios": ["graphics", "video", "brand", "ads", "academy"],
        "whatsapp": "+967736735733",
    }


@app.get("/api/eemp/offers")
def list_offers(
    request: Request,
    tenant_slug: str | None = None,
    tenantSlug: str | None = None,
    scope: str | None = None,
    limit: int = 20,
):
    resolved_tenant = require_authenticated_scope(request, tenant_slug or tenantSlug, scope)
    db_url = get_db_url()
    safe_limit = max(1, min(limit, 100))
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                if resolved_tenant == "all":
                    cur.execute(
                        """
                        SELECT id, company_name, contact_name, email, whatsapp, tenant_slug, currency, notes, created_at
                        FROM eemp.price_offers
                        ORDER BY id DESC
                        LIMIT %s;
                        """,
                        (safe_limit,),
                    )
                else:
                    cur.execute(
                        """
                        SELECT id, company_name, contact_name, email, whatsapp, tenant_slug, currency, notes, created_at
                        FROM eemp.price_offers
                        WHERE tenant_slug = %s
                        ORDER BY id DESC
                        LIMIT %s;
                        """,
                        (resolved_tenant, safe_limit),
                    )
                rows = cur.fetchall()
        return [_serialize_offer(r) for r in rows]
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to fetch offers: {exc}") from exc


@app.post("/api/eemp/offers", status_code=201)
def create_offer(request: Request, payload: PriceOfferIn):
    resolved_tenant = resolve_write_tenant_scope(request, payload.tenant_slug)
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.price_offers
                        (company_name, contact_name, email, whatsapp, tenant_slug, currency, notes)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    RETURNING id, created_at;
                    """,
                    (
                        payload.company_name,
                        payload.contact_name,
                        str(payload.email),
                        payload.whatsapp,
                        resolved_tenant,
                        payload.currency,
                        payload.notes,
                    ),
                )
                row_id, created_at = cur.fetchone()
            conn.commit()
        return {"id": row_id, "tenant_slug": resolved_tenant, "created_at": created_at.isoformat()}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to save offer: {exc}") from exc


@app.get("/api/eemp/offers/{offer_id}")
def get_offer(
    offer_id: int,
    request: Request,
    tenant_slug: str | None = None,
    tenantSlug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenant_slug or tenantSlug, scope)
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                if resolved_tenant == "all":
                    cur.execute(
                        """
                        SELECT id, company_name, contact_name, email, whatsapp, tenant_slug, currency, notes, created_at
                        FROM eemp.price_offers
                        WHERE id = %s
                        LIMIT 1;
                        """,
                        (offer_id,),
                    )
                else:
                    cur.execute(
                        """
                        SELECT id, company_name, contact_name, email, whatsapp, tenant_slug, currency, notes, created_at
                        FROM eemp.price_offers
                        WHERE id = %s AND tenant_slug = %s
                        LIMIT 1;
                        """,
                        (offer_id, resolved_tenant),
                    )
                row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Offer not found in tenant scope")
        return _serialize_offer(row)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to fetch offer: {exc}") from exc


@app.delete("/api/eemp/offers/{offer_id}")
def delete_offer(
    offer_id: int,
    request: Request,
    tenant_slug: str | None = None,
    tenantSlug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenant_slug or tenantSlug, scope)
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                if resolved_tenant == "all":
                    cur.execute(
                        "DELETE FROM eemp.price_offers WHERE id = %s RETURNING id, tenant_slug;",
                        (offer_id,),
                    )
                else:
                    cur.execute(
                        "DELETE FROM eemp.price_offers WHERE id = %s AND tenant_slug = %s RETURNING id, tenant_slug;",
                        (offer_id, resolved_tenant),
                    )
                deleted = cur.fetchone()
            conn.commit()
        if not deleted:
            raise HTTPException(status_code=404, detail="Offer not found in tenant scope")
        return {"ok": True, "deletedId": deleted[0], "tenant_slug": deleted[1]}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to delete offer: {exc}") from exc


@app.options("/api/ops/analytics/track")
def track_analytics_options():
    return JSONResponse(
        content={"ok": True},
        status_code=200,
        headers={"Allow": "POST, OPTIONS"},
    )


@app.post("/api/ops/analytics/track")
async def track_analytics(request: Request):
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") if isinstance(body.get("tenantSlug"), str) else body.get("tenant_slug")
    tenant_slug = resolve_write_tenant_scope(request, raw_slug if isinstance(raw_slug, str) else None)
    session_id = _clean_str(body.get("sessionId") or body.get("session_id"), "sess_direct", 80)
    page_view = _clean_str(body.get("pageView") or body.get("page_view"), "home", 80)
    raw_visitor_type = _clean_str(body.get("visitorType") or body.get("visitor_type"), "public_visitor", 40)
    visitor_type = raw_visitor_type if raw_visitor_type in VALID_VISITOR_TYPES else "public_visitor"
    raw_device_type = _clean_str(body.get("deviceType") or body.get("device_type"), "desktop", 32)
    device_type = raw_device_type if raw_device_type in VALID_DEVICE_TYPES else "desktop"
    country = _clean_str(body.get("country"), "Yemen", 80)
    city = _clean_str(body.get("city"), "Sana'a", 80)
    referrer = _clean_str(body.get("referrer"), "direct", 240)
    locale = "ar" if (body.get("locale") == "ar") else "en"
    raw_duration = body.get("durationSec") if "durationSec" in body else body.get("duration_sec", 35)
    try:
        duration_sec = max(0, min(86400, int(raw_duration)))
    except (TypeError, ValueError):
        duration_sec = 35
    converted = bool(body.get("converted", False))

    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.visitor_events
                        (tenant_slug, session_id, page_view, visitor_type, device_type,
                         country, city, referrer, locale, duration_sec, converted)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING id, tenant_slug, session_id, page_view, visitor_type, device_type,
                              country, city, referrer, locale, duration_sec, converted, created_at;
                    """,
                    (
                        tenant_slug,
                        session_id,
                        page_view,
                        visitor_type,
                        device_type,
                        country,
                        city,
                        referrer,
                        locale,
                        duration_sec,
                        converted,
                    ),
                )
                row = cur.fetchone()
            conn.commit()
        return {"ok": True, "event": _serialize_visitor_event(row)}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to track visitor event: {exc}") from exc


@app.get("/api/ops/overview")
def ops_overview(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
    rangeDays: int = 30,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    safe_days = max(0, min(365, rangeDays))
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                clauses: list[str] = []
                params: list[Any] = []
                if resolved_tenant != "all":
                    clauses.append("tenant_slug = %s")
                    params.append(resolved_tenant)
                if safe_days > 0:
                    clauses.append("created_at >= NOW() - (%s || ' days')::interval")
                    params.append(str(safe_days))
                where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
                cur.execute(
                    f"""
                    SELECT id, tenant_slug, session_id, page_view, visitor_type, device_type,
                           country, city, referrer, locale, duration_sec, converted, created_at
                    FROM eemp.visitor_events
                    {where_sql}
                    ORDER BY created_at DESC
                    LIMIT 2000;
                    """,
                    tuple(params),
                )
                event_rows = cur.fetchall()

                hist_clauses: list[str] = []
                hist_params: list[Any] = []
                if resolved_tenant != "all":
                    hist_clauses.append("tenant_slug = %s")
                    hist_params.append(resolved_tenant)
                hist_where = f"WHERE {' AND '.join(hist_clauses)}" if hist_clauses else ""
                cur.execute(
                    f"""
                    SELECT id, record_code, tenant_slug, module, action_type, entity_type, entity_id,
                           title, summary, actor_name, actor_email, actor_role, severity, snapshot, created_at
                    FROM eemp.history_records
                    {hist_where}
                    ORDER BY created_at DESC
                    LIMIT 100;
                    """,
                    tuple(hist_params),
                )
                history_rows = cur.fetchall()

        total_views = len(event_rows)
        unique_sessions = {r[2] for r in event_rows}
        total_duration = sum(int(r[10] or 0) for r in event_rows)
        total_conversions = sum(1 for r in event_rows if r[11])
        arabic_count = sum(1 for r in event_rows if r[9] == "ar")

        daily_buckets: dict[str, dict[str, Any]] = defaultdict(
            lambda: {"views": 0, "sessions": set(), "conversions": 0}
        )
        tenant_buckets: dict[str, dict[str, Any]] = defaultdict(
            lambda: {"views": 0, "sessions": set(), "conversions": 0}
        )
        page_counter: Counter[str] = Counter()
        device_counter: Counter[str] = Counter()
        country_counter: Counter[str] = Counter()
        referrer_counter: Counter[str] = Counter()
        vtype_counter: Counter[str] = Counter()

        for r in event_rows:
            day_key = r[12].astimezone(timezone.utc).strftime("%Y-%m-%d")
            daily_buckets[day_key]["views"] += 1
            daily_buckets[day_key]["sessions"].add(r[2])
            if r[11]:
                daily_buckets[day_key]["conversions"] += 1

            t_slug = r[1] or PLATFORM_SLUG
            tenant_buckets[t_slug]["views"] += 1
            tenant_buckets[t_slug]["sessions"].add(r[2])
            if r[11]:
                tenant_buckets[t_slug]["conversions"] += 1

            page_counter[r[3] or "home"] += 1
            device_counter[r[5] or "desktop"] += 1
            country_counter[r[6] or "Yemen"] += 1
            referrer_counter[r[8] or "direct"] += 1
            vtype_counter[r[4] or "public_visitor"] += 1

        daily_series = [
            {
                "date": day,
                "views": bucket["views"],
                "uniqueSessions": len(bucket["sessions"]),
                "conversions": bucket["conversions"],
            }
            for day, bucket in sorted(daily_buckets.items())
        ]
        by_tenant = [
            {
                "tenantSlug": t_slug,
                "views": bucket["views"],
                "uniqueVisitors": len(bucket["sessions"]),
                "conversions": bucket["conversions"],
            }
            for t_slug, bucket in sorted(
                tenant_buckets.items(), key=lambda kv: kv[1]["views"], reverse=True
            )
        ]

        now_iso = datetime.now(timezone.utc).isoformat()
        return {
            "tenantSlug": resolved_tenant,
            "analytics": {
                "totalViews": total_views,
                "uniqueVisitors": len(unique_sessions),
                "avgDurationSec": round(total_duration / total_views) if total_views else 0,
                "conversionRatePct": round((total_conversions / total_views) * 100.0, 2)
                if total_views
                else 0.0,
                "totalConversions": total_conversions,
                "arabicSharePct": round((arabic_count / total_views) * 100.0, 1)
                if total_views
                else 0.0,
                "dailySeries": daily_series,
                "topPages": _build_breakdown(page_counter, total_views),
                "byDevice": _build_breakdown(device_counter, total_views),
                "byCountry": _build_breakdown(country_counter, total_views),
                "byReferrer": _build_breakdown(referrer_counter, total_views),
                "byVisitorType": _build_breakdown(vtype_counter, total_views),
                "byTenant": by_tenant,
                "recentEvents": [_serialize_visitor_event(r) for r in event_rows[:50]],
            },
            "history": [_serialize_history_record(r) for r in history_rows],
            "backups": [],
            "backupPolicies": [],
            "templates": [],
            "cleanerMeta": {
                "retentionDays": 7,
                "lastSweepAt": now_iso,
                "totalPurgedLastSweep": 0,
            },
            "updatedAtMs": int(time.time() * 1000),
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to load operations overview: {exc}") from exc


@app.get("/api/ops/history")
def list_ops_history(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
    limit: int = 100,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    safe_limit = max(1, min(200, limit))
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                if resolved_tenant != "all":
                    cur.execute(
                        """
                        SELECT id, record_code, tenant_slug, module, action_type, entity_type, entity_id,
                               title, summary, actor_name, actor_email, actor_role, severity, snapshot, created_at
                        FROM eemp.history_records
                        WHERE tenant_slug = %s
                        ORDER BY created_at DESC
                        LIMIT %s;
                        """,
                        (resolved_tenant, safe_limit),
                    )
                else:
                    cur.execute(
                        """
                        SELECT id, record_code, tenant_slug, module, action_type, entity_type, entity_id,
                               title, summary, actor_name, actor_email, actor_role, severity, snapshot, created_at
                        FROM eemp.history_records
                        ORDER BY created_at DESC
                        LIMIT %s;
                        """,
                        (safe_limit,),
                    )
                rows = cur.fetchall()
        return {"tenantSlug": resolved_tenant, "records": [_serialize_history_record(r) for r in rows]}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to load history records: {exc}") from exc


@app.post("/api/ops/history")
async def create_ops_history(request: Request):
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") if isinstance(body.get("tenantSlug"), str) else body.get("tenant_slug")
    tenant_slug = require_authenticated_scope(
        request,
        raw_slug if isinstance(raw_slug, str) else None,
        allow_all=False,
    )
    module = _clean_str(body.get("module"), "workspace", 80)
    raw_action = _clean_str(body.get("actionType") or body.get("action_type"), "update", 40)
    action_type = raw_action if raw_action in VALID_HISTORY_ACTIONS else "update"
    entity_type = _clean_str(body.get("entityType") or body.get("entity_type"), module, 80)
    entity_id = _clean_str(body.get("entityId") or body.get("entity_id"), "", 120)
    title = _clean_str(body.get("title"), f"{module}.{action_type}", 200)
    summary = _clean_str(body.get("summary"), "", 1000)
    actor_name = _clean_str(body.get("actorName") or body.get("actor_name"), "System", 120)
    actor_email = _clean_str(body.get("actorEmail") or body.get("actor_email"), "", 160)
    actor_role = _clean_str(body.get("actorRole") or body.get("actor_role"), "admin", 60)
    raw_severity = _clean_str(body.get("severity"), "info", 32)
    severity = raw_severity if raw_severity in VALID_HISTORY_SEVERITIES else "info"
    snapshot = body.get("snapshot") if isinstance(body.get("snapshot"), dict) else {}
    record_code = f"HIST-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"

    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.history_records
                        (record_code, tenant_slug, module, action_type, entity_type, entity_id,
                         title, summary, actor_name, actor_email, actor_role, severity, snapshot)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb)
                    RETURNING id, record_code, tenant_slug, module, action_type, entity_type, entity_id,
                              title, summary, actor_name, actor_email, actor_role, severity, snapshot, created_at;
                    """,
                    (
                        record_code,
                        tenant_slug,
                        module,
                        action_type,
                        entity_type,
                        entity_id,
                        title,
                        summary,
                        actor_name,
                        actor_email,
                        actor_role,
                        severity,
                        json.dumps(snapshot),
                    ),
                )
                row = cur.fetchone()
            conn.commit()
        return {"ok": True, "record": _serialize_history_record(row)}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to record history entry: {exc}") from exc


@app.get("/api/commerce/snapshot")
def commerce_snapshot(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    return {
        "tenantSlug": resolved_tenant,
        "rootDomain": get_production_domain(),
        "defaultTaxRatePercent": 15,
        "paymentMethods": [],
        "domains": [],
        "subscriptions": [],
        "oneTimeProjects": [],
        "chartOfAccounts": [],
        "invoices": [],
        "journalEntries": [],
        "expenses": [],
        "updatedAtMs": int(time.time() * 1000),
    }


@app.get("/api/platform/overview")
def platform_overview(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    domain = get_production_domain()
    return {
        "tenantSlug": resolved_tenant,
        "production": {
            "productionDomain": domain,
            "productionUrl": f"https://{domain}",
            "inboundWebhookBase": f"https://webhooks.{domain}",
            "subdomains": [
                {
                    "hostname": f"app.{domain}",
                    "roleEn": "Core SaaS Studio & Tenant Workspaces",
                    "roleAr": "منصة الاستوديو ومساحات المنشآت",
                    "ssl": "TLS 1.3 Active",
                },
                {
                    "hostname": f"api.{domain}",
                    "roleEn": "REST API, AI Concierge & Auth Gateway",
                    "roleAr": "واجهة البرمجة وخدمة العملاء الذكية",
                    "ssl": "TLS 1.3 Active",
                },
                {
                    "hostname": f"portal.{domain}",
                    "roleEn": "White-Label Client & Sales Portal",
                    "roleAr": "بوابة العملاء والمبيعات البيضاء",
                    "ssl": "TLS 1.3 Active",
                },
                {
                    "hostname": f"webhooks.{domain}",
                    "roleEn": "HMAC Webhook & Channel Callback Ingress",
                    "roleAr": "استقبال وإرسال الويب هوك وقنوات التواصل",
                    "ssl": "TLS 1.3 Active",
                },
                {
                    "hostname": f"cdn.{domain}",
                    "roleEn": "Brand Assets, PDF/Excel & Media Delivery",
                    "roleAr": "توزيع الهوية والملفات والوسائط",
                    "ssl": "TLS 1.3 Active",
                },
                {
                    "hostname": f"docs.{domain}",
                    "roleEn": "Public Academy, Manuals & Visitor Guider",
                    "roleAr": "الأكاديمية العامة وأدلة الاستخدام",
                    "ssl": "TLS 1.3 Active",
                },
            ],
            "databaseEngine": "PostgreSQL (eemp_db)",
            "isolationStrategy": "Dedicated eemp schema + strict tenant_slug isolation",
        },
        "tenants": [],
        "users": [],
        "channels": [],
        "messages": [],
        "webhooks": [],
        "deliveries": [],
        "documents": [],
    }


@app.get("/api/deals/overview")
def deals_overview(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    return {
        "tenantSlug": resolved_tenant,
        "proposals": [],
        "messages": [],
        "contracts": [],
        "locations": [],
        "updatedAtMs": int(time.time() * 1000),
    }


@app.get("/api/e2e/overview")
def e2e_overview(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    return {
        "tenantSlug": resolved_tenant,
        "calendar": [],
        "workflows": [],
        "marketIntel": [],
        "experiments": [],
        "attribution": [],
        "stages": [],
        "summary": {
            "totalSpendUsd": 0,
            "totalRevenueUsd": 0,
            "blendedRoas": 0,
            "totalLeads": 0,
            "totalDealsWon": 0,
            "blendedCacUsd": 0,
            "blendedCplUsd": 0,
            "activeWorkflows": 0,
            "scheduledOrPublishedPosts": 0,
            "runningExperiments": 0,
            "overallLifecycleScore": 0,
        },
    }


@app.get("/api/direct/overview")
def direct_overview(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    return {
        "tenantSlug": resolved_tenant,
        "customers": [],
        "requests": [],
        "stats": {
            "totalCustomers": 0,
            "activeRequests": 0,
            "proposalsSubmitted": 0,
            "acceptedProposals": 0,
            "totalQuotedValueUsd": 0,
        },
    }


@app.get("/api/id-engine/registry")
def id_engine_registry(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
    entityType: str = "all",
    status: str = "all",
    search: str = "",
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    return {
        "tenantSlug": resolved_tenant,
        "sequences": [],
        "records": [],
        "countsByType": {},
        "countsByStatus": {},
    }


@app.get("/api/admin-auth/status")
def admin_auth_status(request: Request):
    verified_email = get_verified_admin_email(request)
    return {
        "configured": True,
        "source": "firebase_super_admin",
        "requiredEmail": PLATFORM_SUPER_ADMIN_EMAIL,
        "authenticated": verified_email is not None,
        "authenticatedEmail": verified_email,
    }
