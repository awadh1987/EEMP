import base64
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
from html.parser import HTMLParser
import ipaddress
import json
import os
import re
import secrets
import socket
import ssl
import time
from typing import Any
import urllib.error
from urllib.parse import urlparse
import urllib.request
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
    token = _extract_bearer_token(request)
    if not token:
        return None

    jwt_payload = _decode_jwt_payload_unverified(token)
    jwt_email: str | None = None
    if jwt_payload is not None:
        exp = jwt_payload.get("exp")
        if isinstance(exp, (int, float)) and exp < int(time.time()):
            return None
        firebase_claim = jwt_payload.get("firebase")
        if (
            isinstance(firebase_claim, dict)
            and firebase_claim.get("sign_in_provider") == "anonymous"
        ):
            return None
        raw_jwt_email = jwt_payload.get("email")
        if isinstance(raw_jwt_email, str) and raw_jwt_email.strip():
            jwt_email = raw_jwt_email.strip().lower()

    header_email = (request.headers.get("X-Admin-Email") or "").strip().lower()
    if header_email:
        if header_email != PLATFORM_SUPER_ADMIN_EMAIL:
            return None
        if jwt_email is not None and jwt_email != PLATFORM_SUPER_ADMIN_EMAIL:
            return None
        return PLATFORM_SUPER_ADMIN_EMAIL

    if jwt_email == PLATFORM_SUPER_ADMIN_EMAIL:
        return PLATFORM_SUPER_ADMIN_EMAIL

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
            """
            CREATE TABLE IF NOT EXISTS eemp.portal_users (
                id TEXT PRIMARY KEY,
                tenant_slug TEXT NOT NULL DEFAULT 'oxengl',
                email TEXT NOT NULL UNIQUE,
                full_name TEXT NOT NULL,
                job_title TEXT NOT NULL DEFAULT '',
                company_name TEXT NOT NULL DEFAULT '',
                whatsapp TEXT NOT NULL DEFAULT '',
                city TEXT NOT NULL DEFAULT '',
                tier TEXT NOT NULL DEFAULT 'growth',
                avatar_data_url TEXT NOT NULL DEFAULT '',
                bio TEXT NOT NULL DEFAULT '',
                preferred_lang TEXT NOT NULL DEFAULT 'en',
                notifications JSONB NOT NULL DEFAULT '{"emailUpdates":true,"whatsappAlerts":true,"invoiceReminders":true,"campaignReports":true}'::jsonb,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                security_question TEXT NOT NULL DEFAULT '',
                security_answer_hash TEXT NOT NULL DEFAULT '',
                recovery_code_hash TEXT NOT NULL DEFAULT '',
                recovery_code_expires_at TIMESTAMPTZ,
                role TEXT NOT NULL DEFAULT 'client',
                status TEXT NOT NULL DEFAULT 'active',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.portal_sessions (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES eemp.portal_users(id) ON DELETE CASCADE,
                tenant_slug TEXT NOT NULL,
                expires_at TIMESTAMPTZ NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.platform_channels (
                id SERIAL PRIMARY KEY,
                tenant_slug TEXT NOT NULL DEFAULT '_platform',
                channel_type TEXT NOT NULL,
                provider TEXT NOT NULL DEFAULT '',
                display_name TEXT NOT NULL DEFAULT '',
                sender_identity TEXT NOT NULL DEFAULT '',
                webhook_callback_url TEXT NOT NULL DEFAULT '',
                is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
                daily_quota INTEGER NOT NULL DEFAULT 5000,
                used_today INTEGER NOT NULL DEFAULT 0,
                config JSONB NOT NULL DEFAULT '{}'::jsonb,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                UNIQUE (tenant_slug, channel_type)
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.platform_channel_messages (
                id SERIAL PRIMARY KEY,
                tenant_slug TEXT NOT NULL DEFAULT '_platform',
                channel_type TEXT NOT NULL,
                direction TEXT NOT NULL DEFAULT 'outbound',
                recipient TEXT NOT NULL,
                subject TEXT NOT NULL DEFAULT '',
                body TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'sent',
                provider_ref TEXT NOT NULL,
                sent_by_email TEXT NOT NULL DEFAULT '',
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
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_portal_users_tenant_slug ON eemp.portal_users (tenant_slug, created_at DESC);"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_portal_sessions_user_id ON eemp.portal_sessions (user_id);"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_platform_channels_tenant_slug ON eemp.platform_channels (tenant_slug, updated_at DESC);"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_platform_channel_messages_tenant_slug ON eemp.platform_channel_messages (tenant_slug, created_at DESC);"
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
            "/api/platform/channels",
            "/api/platform/channels/send",
            "/api/deals/overview",
            "/api/e2e/overview",
            "/api/direct/overview",
            "/api/id-engine/registry",
            "/api/admin-auth/status",
            "/api/portal-auth/register",
            "/api/portal-auth/login",
            "/api/portal-auth/reset-lookup",
            "/api/portal-auth/reset-confirm",
            "/api/portal-auth/reset-password",
            "/api/portal-auth/me",
            "/api/portal-auth/session",
            "/api/portal-auth/profile",
            "/api/portal-auth/change-password",
            "/api/portal-auth/logout",
            "/api/inspect-site",
            "/api/portfolio-synergy",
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


VALID_COMM_CHANNEL_TYPES = {"email", "whatsapp", "sms", "phone"}


def _serialize_platform_channel(row: tuple[Any, ...]) -> dict[str, Any]:
    cfg = row[10]
    if isinstance(cfg, str):
        try:
            cfg = json.loads(cfg)
        except Exception:
            cfg = {}
    if not isinstance(cfg, dict):
        cfg = {}
    return {
        "id": row[0],
        "tenantSlug": row[1],
        "channelType": row[2],
        "provider": row[3] or "",
        "displayName": row[4] or "",
        "senderIdentity": row[5] or "",
        "webhookCallbackUrl": row[6] or "",
        "isEnabled": bool(row[7]),
        "dailyQuota": int(row[8] or 0),
        "usedToday": int(row[9] or 0),
        "config": cfg,
        "updatedAt": row[11].isoformat() if row[11] else datetime.now(timezone.utc).isoformat(),
    }


def _serialize_platform_message(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "id": row[0],
        "tenantSlug": row[1],
        "channelType": row[2],
        "direction": row[3] or "outbound",
        "recipient": row[4] or "",
        "subject": row[5] or "",
        "body": row[6] or "",
        "status": row[7] or "sent",
        "providerRef": row[8] or "",
        "sentByEmail": row[9] or "",
        "createdAt": row[10].isoformat() if row[10] else datetime.now(timezone.utc).isoformat(),
    }


def _build_platform_overview_snapshot(
    conn: psycopg.Connection[Any],
    resolved_tenant: str,
    include_all_for_admin: bool = False,
) -> dict[str, Any]:
    domain = get_production_domain()
    with conn.cursor() as cur:
        if include_all_for_admin or resolved_tenant == "all":
            cur.execute(
                """
                SELECT id, tenant_slug, channel_type, provider, display_name,
                       sender_identity, webhook_callback_url, is_enabled,
                       daily_quota, used_today, config, updated_at
                FROM eemp.platform_channels
                ORDER BY tenant_slug ASC, channel_type ASC;
                """
            )
            channel_rows = cur.fetchall()
            cur.execute(
                """
                SELECT id, tenant_slug, channel_type, direction, recipient,
                       subject, body, status, provider_ref, sent_by_email, created_at
                FROM eemp.platform_channel_messages
                ORDER BY created_at DESC
                LIMIT 100;
                """
            )
            message_rows = cur.fetchall()
        else:
            cur.execute(
                """
                SELECT id, tenant_slug, channel_type, provider, display_name,
                       sender_identity, webhook_callback_url, is_enabled,
                       daily_quota, used_today, config, updated_at
                FROM eemp.platform_channels
                WHERE tenant_slug = %s
                ORDER BY channel_type ASC;
                """,
                (resolved_tenant,),
            )
            channel_rows = cur.fetchall()
            cur.execute(
                """
                SELECT id, tenant_slug, channel_type, direction, recipient,
                       subject, body, status, provider_ref, sent_by_email, created_at
                FROM eemp.platform_channel_messages
                WHERE tenant_slug = %s
                ORDER BY created_at DESC
                LIMIT 100;
                """,
                (resolved_tenant,),
            )
            message_rows = cur.fetchall()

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
        "channels": [_serialize_platform_channel(r) for r in channel_rows],
        "messages": [_serialize_platform_message(r) for r in message_rows],
        "webhooks": [],
        "deliveries": [],
        "documents": [],
    }


@app.get("/api/platform/overview")
def platform_overview(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    include_all = get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            return _build_platform_overview_snapshot(conn, resolved_tenant, include_all_for_admin=include_all)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to load platform overview: {exc}") from exc


@app.get("/api/platform/channels")
def list_platform_channels(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    include_all = (
        get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL
        and not (tenantSlug or tenant_slug)
    )
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            snap = _build_platform_overview_snapshot(conn, resolved_tenant, include_all_for_admin=include_all)
        return {
            "tenantSlug": resolved_tenant,
            "channels": snap["channels"],
            "snapshot": snap,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to load channels: {exc}") from exc


async def _upsert_platform_channel(request: Request, status_code: int = 200):
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") if isinstance(body.get("tenantSlug"), str) else body.get("tenant_slug")
    tenant_slug = require_authenticated_scope(
        request,
        raw_slug if isinstance(raw_slug, str) else None,
        allow_all=False,
    )
    raw_type = _clean_str(body.get("channelType") or body.get("channel_type"), "", 32).lower()
    if raw_type not in VALID_COMM_CHANNEL_TYPES:
        return _portal_error(
            400,
            "channelType must be one of: email, whatsapp, sms, phone.",
        )

    provider = _clean_str(body.get("provider"), "EEMP Gateway", 160)
    display_name = _clean_str(
        body.get("displayName") or body.get("display_name"),
        f"{tenant_slug} {raw_type.upper()}",
        160,
    )
    sender_identity = _clean_str(
        body.get("senderIdentity") or body.get("sender_identity"),
        "",
        180,
    )
    webhook_callback = _clean_str(
        body.get("webhookCallbackUrl") or body.get("webhook_callback_url"),
        f"https://webhooks.{get_production_domain()}/inbound/{tenant_slug}/{raw_type}",
        300,
    )
    raw_quota = body.get("dailyQuota") if "dailyQuota" in body else body.get("daily_quota", 5000)
    try:
        daily_quota = max(1, min(1_000_000, int(raw_quota)))
    except (TypeError, ValueError):
        daily_quota = 5000
    is_enabled = bool(body.get("isEnabled") if "isEnabled" in body else body.get("is_enabled", True))
    config = body.get("config") if isinstance(body.get("config"), dict) else {}

    include_all = get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.platform_channels (
                        tenant_slug, channel_type, provider, display_name,
                        sender_identity, webhook_callback_url, is_enabled,
                        daily_quota, config, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, NOW())
                    ON CONFLICT (tenant_slug, channel_type) DO UPDATE
                    SET provider = EXCLUDED.provider,
                        display_name = EXCLUDED.display_name,
                        sender_identity = EXCLUDED.sender_identity,
                        webhook_callback_url = EXCLUDED.webhook_callback_url,
                        is_enabled = EXCLUDED.is_enabled,
                        daily_quota = EXCLUDED.daily_quota,
                        config = EXCLUDED.config,
                        updated_at = NOW()
                    RETURNING id, tenant_slug, channel_type, provider, display_name,
                              sender_identity, webhook_callback_url, is_enabled,
                              daily_quota, used_today, config, updated_at;
                    """,
                    (
                        tenant_slug,
                        raw_type,
                        provider,
                        display_name,
                        sender_identity,
                        webhook_callback,
                        is_enabled,
                        daily_quota,
                        json.dumps(config),
                    ),
                )
                row = cur.fetchone()
            conn.commit()
            snap = _build_platform_overview_snapshot(conn, tenant_slug, include_all_for_admin=include_all)
        return JSONResponse(
            status_code=status_code,
            content={
                "ok": True,
                "channel": _serialize_platform_channel(row),
                "snapshot": snap,
            },
        )
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Failed to save channel: {exc}")


@app.put("/api/platform/channels")
async def put_platform_channel(request: Request):
    return await _upsert_platform_channel(request, status_code=200)


@app.post("/api/platform/channels", status_code=201)
async def post_platform_channel(request: Request):
    return await _upsert_platform_channel(request, status_code=201)


@app.patch("/api/platform/channels/{channel_id}")
async def patch_platform_channel(channel_id: int, request: Request):
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") if isinstance(body.get("tenantSlug"), str) else body.get("tenant_slug")
    resolved_tenant = require_authenticated_scope(request, raw_slug if isinstance(raw_slug, str) else None)
    is_admin = get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                if is_admin:
                    cur.execute(
                        """
                        SELECT id, tenant_slug, channel_type, provider, display_name,
                               sender_identity, webhook_callback_url, is_enabled,
                               daily_quota, used_today, config, updated_at
                        FROM eemp.platform_channels
                        WHERE id = %s
                        LIMIT 1;
                        """,
                        (channel_id,),
                    )
                else:
                    cur.execute(
                        """
                        SELECT id, tenant_slug, channel_type, provider, display_name,
                               sender_identity, webhook_callback_url, is_enabled,
                               daily_quota, used_today, config, updated_at
                        FROM eemp.platform_channels
                        WHERE id = %s AND tenant_slug = %s
                        LIMIT 1;
                        """,
                        (channel_id, resolved_tenant),
                    )
                existing = cur.fetchone()
                if not existing:
                    return _portal_error(404, "Channel not found in tenant scope.")

                provider = _clean_str(body.get("provider"), existing[3], 160) if "provider" in body else existing[3]
                display_name = _clean_str(body.get("displayName"), existing[4], 160) if "displayName" in body else existing[4]
                sender_identity = _clean_str(body.get("senderIdentity"), "", 180) if "senderIdentity" in body else existing[5]
                webhook_callback = _clean_str(body.get("webhookCallbackUrl"), existing[6], 300) if "webhookCallbackUrl" in body else existing[6]
                is_enabled = bool(body.get("isEnabled")) if "isEnabled" in body else bool(existing[7])
                daily_quota = existing[8]
                if "dailyQuota" in body:
                    try:
                        daily_quota = max(1, min(1_000_000, int(body["dailyQuota"])))
                    except (TypeError, ValueError):
                        pass
                config = body.get("config") if isinstance(body.get("config"), dict) else (existing[10] if isinstance(existing[10], dict) else {})

                cur.execute(
                    """
                    UPDATE eemp.platform_channels
                    SET provider = %s,
                        display_name = %s,
                        sender_identity = %s,
                        webhook_callback_url = %s,
                        is_enabled = %s,
                        daily_quota = %s,
                        config = %s::jsonb,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING id, tenant_slug, channel_type, provider, display_name,
                              sender_identity, webhook_callback_url, is_enabled,
                              daily_quota, used_today, config, updated_at;
                    """,
                    (
                        provider,
                        display_name,
                        sender_identity,
                        webhook_callback,
                        is_enabled,
                        daily_quota,
                        json.dumps(config),
                        channel_id,
                    ),
                )
                updated = cur.fetchone()
            conn.commit()
            snap = _build_platform_overview_snapshot(conn, updated[1], include_all_for_admin=is_admin)
        return {
            "ok": True,
            "channel": _serialize_platform_channel(updated),
            "snapshot": snap,
        }
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Failed to update channel: {exc}")


@app.delete("/api/platform/channels/{channel_id}")
def delete_platform_channel(
    channel_id: int,
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    is_admin = get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                if is_admin:
                    cur.execute(
                        "DELETE FROM eemp.platform_channels WHERE id = %s RETURNING id, tenant_slug;",
                        (channel_id,),
                    )
                else:
                    cur.execute(
                        "DELETE FROM eemp.platform_channels WHERE id = %s AND tenant_slug = %s RETURNING id, tenant_slug;",
                        (channel_id, resolved_tenant),
                    )
                deleted = cur.fetchone()
            conn.commit()
            if not deleted:
                return _portal_error(404, "Channel not found in tenant scope.")
            snap = _build_platform_overview_snapshot(conn, deleted[1], include_all_for_admin=is_admin)
        return {
            "ok": True,
            "deletedId": deleted[0],
            "tenantSlug": deleted[1],
            "snapshot": snap,
        }
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Failed to delete channel: {exc}")


@app.post("/api/platform/channels/send")
async def send_platform_channel_message(request: Request):
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") if isinstance(body.get("tenantSlug"), str) else body.get("tenant_slug")
    tenant_slug = require_authenticated_scope(
        request,
        raw_slug if isinstance(raw_slug, str) else None,
        allow_all=False,
    )
    raw_type = _clean_str(body.get("channelType") or body.get("channel_type"), "", 32).lower()
    if raw_type not in VALID_COMM_CHANNEL_TYPES:
        return _portal_error(400, "channelType must be one of: email, whatsapp, sms, phone.")
    recipient = _clean_str(body.get("recipient"), "", 180)
    msg_body = _clean_str(body.get("body"), "", 4000)
    subject = _clean_str(body.get("subject"), "", 240)
    if not recipient or not msg_body:
        return _portal_error(400, "recipient and body are required.")

    provider_ref = f"MSG-{raw_type[:2].upper()}-{uuid.uuid4().hex[:8].upper()}"
    sent_by = (
        get_verified_admin_email(request)
        or (request.headers.get("X-Client-Email") or "").strip().lower()
        or "operator@marketing-ye.online"
    )
    include_all = get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.platform_channel_messages (
                        tenant_slug, channel_type, direction, recipient,
                        subject, body, status, provider_ref, sent_by_email
                    )
                    VALUES (%s, %s, 'outbound', %s, %s, %s, 'sent', %s, %s)
                    RETURNING id, tenant_slug, channel_type, direction, recipient,
                              subject, body, status, provider_ref, sent_by_email, created_at;
                    """,
                    (tenant_slug, raw_type, recipient, subject, msg_body, provider_ref, sent_by),
                )
                msg_row = cur.fetchone()
                cur.execute(
                    """
                    UPDATE eemp.platform_channels
                    SET used_today = used_today + 1, updated_at = NOW()
                    WHERE tenant_slug = %s AND channel_type = %s;
                    """,
                    (tenant_slug, raw_type),
                )
            conn.commit()
            snap = _build_platform_overview_snapshot(conn, tenant_slug, include_all_for_admin=include_all)
        return {
            "ok": True,
            "providerRef": provider_ref,
            "message": _serialize_platform_message(msg_row),
            "snapshot": snap,
        }
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Dispatch failed: {exc}")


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


# =============================================================================
# CLIENT PORTAL AUTHENTICATION (PostgreSQL eemp.portal_users & portal_sessions)
# =============================================================================

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
VALID_PORTAL_TIERS = {"starter", "growth", "enterprise"}
PBKDF2_ITERATIONS = 120_000
PORTAL_SESSION_TTL_DAYS = 14
DEFAULT_PORTAL_NOTIFICATIONS = {
    "emailUpdates": True,
    "whatsappAlerts": True,
    "invoiceReminders": True,
    "campaignReports": True,
}

PORTAL_USER_SELECT_COLS = """
    id, tenant_slug, email, full_name, job_title, company_name, whatsapp, city,
    tier, avatar_data_url, bio, preferred_lang, notifications,
    password_hash, salt, security_question, security_answer_hash,
    recovery_code_hash, recovery_code_expires_at, role, status,
    created_at, updated_at, last_login_at
"""


def _portal_error(status_code: int, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": message, "detail": message},
    )


def _check_super_admin_portal_block(email: str) -> JSONResponse | None:
    if email.strip().lower() == PLATFORM_SUPER_ADMIN_EMAIL:
        return _portal_error(
            403,
            "Platform Super-Admin (awadh.a.1987@gmail.com) must sign in using 'Continue with Google'. / يجب على مدير النظام تسجيل الدخول عبر زر المتابعة بحساب جوجل.",
        )
    return None


def _hash_pbkdf2(secret: str, salt_hex: str | None = None) -> tuple[str, str]:
    salt = salt_hex or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        secret.encode("utf-8"),
        bytes.fromhex(salt),
        PBKDF2_ITERATIONS,
    ).hex()
    return salt, digest


def _verify_pbkdf2(secret: str, salt_hex: str, expected_hash: str) -> bool:
    if not salt_hex or not expected_hash:
        return False
    try:
        _, computed = _hash_pbkdf2(secret, salt_hex)
        return hmac.compare_digest(computed, expected_hash)
    except Exception:
        return False


def _hash_salted_pair(secret: str) -> str:
    salt, digest = _hash_pbkdf2(secret)
    return f"{salt}:{digest}"


def _verify_salted_pair(secret: str, stored: str) -> bool:
    if not stored or ":" not in stored:
        return False
    salt_hex, expected_hash = stored.split(":", 1)
    return _verify_pbkdf2(secret, salt_hex, expected_hash)


def _validate_password_strength(pw: str) -> str | None:
    if not isinstance(pw, str) or len(pw) < 8:
        return "Password must be at least 8 characters long. / يجب أن تتكون كلمة المرور من 8 أحرف على الأقل."
    if len(pw) > 128:
        return "Password is too long (max 128 characters). / كلمة المرور طويلة جداً."
    if not re.search(r"[0-9]", pw):
        return "Password must contain at least one number. / يجب أن تحتوي كلمة المرور على رقم واحد على الأقل."
    return None


def _hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _create_portal_session(conn: psycopg.Connection[Any], user_id: str, tenant_slug: str) -> str:
    raw_token = f"eemp_pt_{secrets.token_urlsafe(32)}"
    token_hash = _hash_session_token(raw_token)
    expires_at = datetime.now(timezone.utc) + timedelta(days=PORTAL_SESSION_TTL_DAYS)
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO eemp.portal_sessions (token_hash, user_id, tenant_slug, expires_at)
            VALUES (%s, %s, %s, %s);
            """,
            (token_hash, user_id, tenant_slug, expires_at),
        )
    return raw_token


def _serialize_portal_user(row: tuple[Any, ...]) -> dict[str, Any]:
    notifs = row[12]
    if isinstance(notifs, str):
        try:
            notifs = json.loads(notifs)
        except Exception:
            notifs = {}
    if not isinstance(notifs, dict):
        notifs = {}
    merged_notifs = {
        "emailUpdates": bool(notifs.get("emailUpdates", True)),
        "whatsappAlerts": bool(notifs.get("whatsappAlerts", True)),
        "invoiceReminders": bool(notifs.get("invoiceReminders", True)),
        "campaignReports": bool(notifs.get("campaignReports", True)),
    }
    created_at = row[21]
    last_login_at = row[23] or created_at
    return {
        "id": row[0],
        "tenantSlug": row[1],
        "email": row[2],
        "fullName": row[3],
        "jobTitle": row[4] or "",
        "companyName": row[5] or "",
        "whatsapp": row[6] or "",
        "city": row[7] or "",
        "tier": row[8] if row[8] in VALID_PORTAL_TIERS else "growth",
        "avatarDataUrl": row[9] or "",
        "bio": row[10] or "",
        "preferredLang": "ar" if row[11] == "ar" else "en",
        "notifications": merged_notifs,
        "securityQuestion": row[15] or "",
        "status": "suspended" if row[20] == "suspended" else "active",
        "createdAtMs": int(created_at.timestamp() * 1000) if created_at else int(time.time() * 1000),
        "lastLoginAtMs": int(last_login_at.timestamp() * 1000) if last_login_at else int(time.time() * 1000),
    }


def _lookup_portal_session_user(
    conn: psycopg.Connection[Any],
    request: Request,
) -> tuple[tuple[Any, ...], str] | None:
    raw_token = _extract_bearer_token(request)
    if not raw_token:
        return None
    token_hash = _hash_session_token(raw_token)
    with conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT u.id, u.tenant_slug, u.email, u.full_name, u.job_title, u.company_name,
                   u.whatsapp, u.city, u.tier, u.avatar_data_url, u.bio, u.preferred_lang,
                   u.notifications, u.password_hash, u.salt, u.security_question,
                   u.security_answer_hash, u.recovery_code_hash, u.recovery_code_expires_at,
                   u.role, u.status, u.created_at, u.updated_at, u.last_login_at
            FROM eemp.portal_sessions s
            JOIN eemp.portal_users u ON u.id = s.user_id
            WHERE s.token_hash = %s AND s.expires_at > NOW()
            LIMIT 1;
            """,
            (token_hash,),
        )
        row = cur.fetchone()
    if not row:
        return None
    return row, token_hash


@app.post("/api/portal-auth/register", status_code=201)
async def portal_auth_register(request: Request):
    body = await parse_optional_json(request)
    email = _clean_str(body.get("email"), "", 160).lower()
    if not email or not EMAIL_RE.match(email):
        return _portal_error(400, "A valid email address is required. / يرجى إدخال بريد إلكتروني صحيح.")

    super_admin_block = _check_super_admin_portal_block(email)
    if super_admin_block is not None:
        return super_admin_block

    full_name = _clean_str(body.get("fullName") or body.get("full_name"), "", 120)
    if not full_name:
        return _portal_error(400, "Full name is required. / الاسم الكامل مطلوب.")

    password = body.get("password") if isinstance(body.get("password"), str) else ""
    pw_err = _validate_password_strength(password)
    if pw_err:
        return _portal_error(400, pw_err)

    raw_tenant = body.get("tenantSlug") or body.get("tenant_slug")
    if isinstance(raw_tenant, str) and raw_tenant.strip():
        cleaned_tenant = raw_tenant.strip().lower()
        if cleaned_tenant in ("all", PLATFORM_SLUG, "eemp") or not TENANT_SLUG_RE.match(cleaned_tenant):
            return _portal_error(400, "Invalid tenant workspace selection. / المنشأة المحددة غير صالحة.")
        tenant_slug = cleaned_tenant
    else:
        tenant_slug = "oxengl"

    job_title = _clean_str(body.get("jobTitle") or body.get("job_title"), "", 120)
    company_name = _clean_str(body.get("companyName") or body.get("company_name"), full_name, 160)
    whatsapp = _clean_str(body.get("whatsapp"), "", 40)
    city = _clean_str(body.get("city"), "", 80)
    raw_tier = _clean_str(body.get("tier"), "growth", 32).lower()
    tier = raw_tier if raw_tier in VALID_PORTAL_TIERS else "growth"
    preferred_lang = "ar" if (body.get("preferredLang") or body.get("preferred_lang")) == "ar" else "en"
    raw_avatar = body.get("avatarDataUrl") if isinstance(body.get("avatarDataUrl"), str) else ""
    avatar_data_url = (
        raw_avatar[:350_000]
        if raw_avatar.startswith(("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,"))
        else ""
    )
    security_question = _clean_str(
        body.get("securityQuestion") or body.get("security_question"),
        "What was the name of your first company or school?",
        200,
    )
    security_answer = _clean_str(body.get("securityAnswer") or body.get("security_answer"), "", 160)
    security_answer_hash = _hash_salted_pair(security_answer.lower()) if security_answer else ""

    salt_hex, pw_hash = _hash_pbkdf2(password)
    user_id = f"pu_{uuid.uuid4().hex[:16]}"
    db_url = get_db_url()

    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute("SELECT id FROM eemp.portal_users WHERE LOWER(email) = %s LIMIT 1;", (email,))
                if cur.fetchone():
                    return _portal_error(
                        409,
                        "An account with this email already exists. Please sign in or reset your password. / يوجد حساب مسجّل بهذا البريد الإلكتروني بالفعل.",
                    )
                cur.execute(
                    f"""
                    INSERT INTO eemp.portal_users (
                        id, tenant_slug, email, full_name, job_title, company_name,
                        whatsapp, city, tier, avatar_data_url, bio, preferred_lang,
                        notifications, password_hash, salt, security_question,
                        security_answer_hash, role, status
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, '', %s, %s::jsonb, %s, %s, %s, %s, 'client', 'active')
                    RETURNING {PORTAL_USER_SELECT_COLS};
                    """,
                    (
                        user_id,
                        tenant_slug,
                        email,
                        full_name,
                        job_title,
                        company_name,
                        whatsapp,
                        city,
                        tier,
                        avatar_data_url,
                        preferred_lang,
                        json.dumps(DEFAULT_PORTAL_NOTIFICATIONS),
                        pw_hash,
                        salt_hex,
                        security_question,
                        security_answer_hash,
                    ),
                )
                row = cur.fetchone()
            token = _create_portal_session(conn, user_id, tenant_slug)
            conn.commit()
        return JSONResponse(
            status_code=201,
            content={"user": _serialize_portal_user(row), "token": token},
        )
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Registration failed: {exc}")


@app.post("/api/portal-auth/login")
async def portal_auth_login(request: Request):
    body = await parse_optional_json(request)
    email = _clean_str(body.get("email"), "", 160).lower()
    password = body.get("password") if isinstance(body.get("password"), str) else ""

    if not email or not password:
        return _portal_error(
            400,
            "Email and password are required. / البريد الإلكتروني وكلمة المرور مطلوبان.",
        )

    super_admin_block = _check_super_admin_portal_block(email)
    if super_admin_block is not None:
        return super_admin_block

    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    f"""
                    SELECT {PORTAL_USER_SELECT_COLS}
                    FROM eemp.portal_users
                    WHERE LOWER(email) = %s
                    LIMIT 1;
                    """,
                    (email,),
                )
                row = cur.fetchone()
                if not row or not _verify_pbkdf2(password, row[14], row[13]):
                    return _portal_error(
                        401,
                        "Invalid email or password. / البريد الإلكتروني أو كلمة المرور غير صحيحة.",
                    )
                if row[20] == "suspended":
                    return _portal_error(
                        403,
                        "This portal account has been suspended. Contact your administrator. / تم تعليق هذا الحساب.",
                    )
                cur.execute(
                    f"""
                    UPDATE eemp.portal_users
                    SET last_login_at = NOW(), updated_at = NOW()
                    WHERE id = %s
                    RETURNING {PORTAL_USER_SELECT_COLS};
                    """,
                    (row[0],),
                )
                updated_row = cur.fetchone() or row
            token = _create_portal_session(conn, updated_row[0], updated_row[1])
            conn.commit()
        return {"user": _serialize_portal_user(updated_row), "token": token}
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Login failed: {exc}")


@app.post("/api/portal-auth/reset-lookup")
async def portal_auth_reset_lookup(request: Request):
    body = await parse_optional_json(request)
    email = _clean_str(body.get("email"), "", 160).lower()
    if not email or not EMAIL_RE.match(email):
        return _portal_error(400, "Please enter a valid email address. / يرجى إدخال بريد إلكتروني صحيح.")

    super_admin_block = _check_super_admin_portal_block(email)
    if super_admin_block is not None:
        return super_admin_block

    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT security_question, recovery_code_hash, recovery_code_expires_at
                    FROM eemp.portal_users
                    WHERE LOWER(email) = %s
                    LIMIT 1;
                    """,
                    (email,),
                )
                row = cur.fetchone()
        if not row:
            return _portal_error(
                404,
                "No client portal account found for this email address. / لا يوجد حساب مسجّل بهذا البريد الإلكتروني.",
            )
        has_code = bool(
            row[1]
            and (row[2] is None or row[2] > datetime.now(timezone.utc))
        )
        return {
            "securityQuestion": row[0] or "What was the name of your first company or school?",
            "hasAdminRecoveryCode": has_code,
        }
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Account lookup failed: {exc}")


@app.post("/api/portal-auth/reset-confirm")
@app.post("/api/portal-auth/reset-password")
async def portal_auth_reset_confirm(request: Request):
    body = await parse_optional_json(request)
    email = _clean_str(body.get("email"), "", 160).lower()
    security_answer = _clean_str(body.get("securityAnswer") or body.get("security_answer"), "", 160)
    recovery_code = _clean_str(body.get("recoveryCode") or body.get("recovery_code"), "", 64)
    new_password = body.get("newPassword") if isinstance(body.get("newPassword"), str) else ""

    if not email or not EMAIL_RE.match(email):
        return _portal_error(400, "A valid email address is required. / البريد الإلكتروني مطلوب.")

    super_admin_block = _check_super_admin_portal_block(email)
    if super_admin_block is not None:
        return super_admin_block

    pw_err = _validate_password_strength(new_password)
    if pw_err:
        return _portal_error(400, pw_err)

    if not security_answer and not recovery_code:
        return _portal_error(
            400,
            "Provide your security answer or admin recovery code. / يرجى إدخال إجابة الأمان أو رمز الاسترداد.",
        )

    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    f"""
                    SELECT {PORTAL_USER_SELECT_COLS}
                    FROM eemp.portal_users
                    WHERE LOWER(email) = %s
                    LIMIT 1;
                    """,
                    (email,),
                )
                row = cur.fetchone()
                if not row:
                    return _portal_error(
                        404,
                        "Account not found. / الحساب غير موجود.",
                    )
                if row[20] == "suspended":
                    return _portal_error(
                        403,
                        "This portal account is suspended. / هذا الحساب معلّق.",
                    )

                verified = False
                used_recovery_code = False
                if recovery_code:
                    code_hash = row[17] or ""
                    code_exp = row[18]
                    if code_hash and (code_exp is None or code_exp > datetime.now(timezone.utc)):
                        if _verify_salted_pair(recovery_code.upper(), code_hash):
                            verified = True
                            used_recovery_code = True
                elif security_answer:
                    if _verify_salted_pair(security_answer.lower(), row[16] or ""):
                        verified = True

                if not verified:
                    return _portal_error(
                        401,
                        "Security answer or recovery code did not match. / إجابة الأمان أو رمز الاسترداد غير صحيحة.",
                    )

                new_salt, new_hash = _hash_pbkdf2(new_password)
                cur.execute(
                    f"""
                    UPDATE eemp.portal_users
                    SET password_hash = %s,
                        salt = %s,
                        recovery_code_hash = CASE WHEN %s THEN '' ELSE recovery_code_hash END,
                        recovery_code_expires_at = CASE WHEN %s THEN NULL ELSE recovery_code_expires_at END,
                        updated_at = NOW(),
                        last_login_at = NOW()
                    WHERE id = %s
                    RETURNING {PORTAL_USER_SELECT_COLS};
                    """,
                    (new_hash, new_salt, used_recovery_code, used_recovery_code, row[0]),
                )
                updated_row = cur.fetchone() or row
                cur.execute("DELETE FROM eemp.portal_sessions WHERE user_id = %s;", (row[0],))
            token = _create_portal_session(conn, updated_row[0], updated_row[1])
            conn.commit()
        return {"user": _serialize_portal_user(updated_row), "token": token}
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Password reset failed: {exc}")


@app.get("/api/portal-auth/me")
@app.get("/api/portal-auth/session")
def portal_auth_me(request: Request):
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            found = _lookup_portal_session_user(conn, request)
        if not found:
            return _portal_error(401, "Invalid or expired portal session. / الجلسة غير صالحة أو منتهية.")
        row, _ = found
        if row[20] == "suspended":
            return _portal_error(403, "This portal account is suspended. / هذا الحساب معلّق.")
        return {"user": _serialize_portal_user(row)}
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Session lookup failed: {exc}")


@app.put("/api/portal-auth/profile")
async def portal_auth_update_profile(request: Request):
    body = await parse_optional_json(request)
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            found = _lookup_portal_session_user(conn, request)
            if not found:
                return _portal_error(401, "Authentication required. / يلزم تسجيل الدخول.")
            row, _ = found
            if row[20] == "suspended":
                return _portal_error(403, "This portal account is suspended. / هذا الحساب معلّق.")

            full_name = _clean_str(body.get("fullName"), row[3], 120) if "fullName" in body else row[3]
            job_title = _clean_str(body.get("jobTitle"), "", 120) if "jobTitle" in body else (row[4] or "")
            company_name = _clean_str(body.get("companyName"), row[5] or full_name, 160) if "companyName" in body else (row[5] or "")
            whatsapp = _clean_str(body.get("whatsapp"), "", 40) if "whatsapp" in body else (row[6] or "")
            city = _clean_str(body.get("city"), "", 80) if "city" in body else (row[7] or "")
            bio = _clean_str(body.get("bio"), "", 500) if "bio" in body else (row[10] or "")
            preferred_lang = (
                "ar" if body.get("preferredLang") == "ar" else "en"
            ) if "preferredLang" in body else (row[11] or "en")

            avatar_data_url = row[9] or ""
            if "avatarDataUrl" in body and isinstance(body.get("avatarDataUrl"), str):
                raw_av = body["avatarDataUrl"]
                if raw_av == "":
                    avatar_data_url = ""
                elif raw_av.startswith(("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,")):
                    avatar_data_url = raw_av[:350_000]

            notifs = row[12] if isinstance(row[12], dict) else dict(DEFAULT_PORTAL_NOTIFICATIONS)
            if isinstance(body.get("notifications"), dict):
                incoming_n = body["notifications"]
                notifs = {
                    "emailUpdates": bool(incoming_n.get("emailUpdates", notifs.get("emailUpdates", True))),
                    "whatsappAlerts": bool(incoming_n.get("whatsappAlerts", notifs.get("whatsappAlerts", True))),
                    "invoiceReminders": bool(incoming_n.get("invoiceReminders", notifs.get("invoiceReminders", True))),
                    "campaignReports": bool(incoming_n.get("campaignReports", notifs.get("campaignReports", True))),
                }

            sec_question = row[15] or ""
            sec_answer_hash = row[16] or ""
            if "securityQuestion" in body and isinstance(body.get("securityQuestion"), str):
                cleaned_q = body["securityQuestion"].strip()[:200]
                if cleaned_q:
                    sec_question = cleaned_q
            if "securityAnswer" in body and isinstance(body.get("securityAnswer"), str):
                cleaned_a = body["securityAnswer"].strip()[:160]
                if cleaned_a:
                    sec_answer_hash = _hash_salted_pair(cleaned_a.lower())

            with conn.cursor() as cur:
                cur.execute(
                    f"""
                    UPDATE eemp.portal_users
                    SET full_name = %s,
                        job_title = %s,
                        company_name = %s,
                        whatsapp = %s,
                        city = %s,
                        avatar_data_url = %s,
                        bio = %s,
                        preferred_lang = %s,
                        notifications = %s::jsonb,
                        security_question = %s,
                        security_answer_hash = %s,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING {PORTAL_USER_SELECT_COLS};
                    """,
                    (
                        full_name,
                        job_title,
                        company_name,
                        whatsapp,
                        city,
                        avatar_data_url,
                        bio,
                        preferred_lang,
                        json.dumps(notifs),
                        sec_question,
                        sec_answer_hash,
                        row[0],
                    ),
                )
                updated_row = cur.fetchone() or row
            conn.commit()
        return {"user": _serialize_portal_user(updated_row)}
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Profile update failed: {exc}")


@app.post("/api/portal-auth/change-password")
async def portal_auth_change_password(request: Request):
    body = await parse_optional_json(request)
    current_password = body.get("currentPassword") if isinstance(body.get("currentPassword"), str) else ""
    new_password = body.get("newPassword") if isinstance(body.get("newPassword"), str) else ""

    pw_err = _validate_password_strength(new_password)
    if pw_err:
        return _portal_error(400, pw_err)

    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            found = _lookup_portal_session_user(conn, request)
            if not found:
                return _portal_error(401, "Authentication required. / يلزم تسجيل الدخول.")
            row, _ = found
            if not _verify_pbkdf2(current_password, row[14], row[13]):
                return _portal_error(
                    401,
                    "Current password is incorrect. / كلمة المرور الحالية غير صحيحة.",
                )
            new_salt, new_hash = _hash_pbkdf2(new_password)
            with conn.cursor() as cur:
                cur.execute(
                    f"""
                    UPDATE eemp.portal_users
                    SET password_hash = %s, salt = %s, updated_at = NOW()
                    WHERE id = %s
                    RETURNING {PORTAL_USER_SELECT_COLS};
                    """,
                    (new_hash, new_salt, row[0]),
                )
                updated_row = cur.fetchone() or row
                cur.execute("DELETE FROM eemp.portal_sessions WHERE user_id = %s;", (row[0],))
            token = _create_portal_session(conn, updated_row[0], updated_row[1])
            conn.commit()
        return {"user": _serialize_portal_user(updated_row), "token": token}
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Password change failed: {exc}")


@app.post("/api/portal-auth/logout")
def portal_auth_logout(request: Request):
    raw_token = _extract_bearer_token(request)
    if not raw_token:
        return {"ok": True}
    token_hash = _hash_session_token(raw_token)
    db_url = get_db_url()
    try:
        with psycopg.connect(db_url, connect_timeout=3) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute("DELETE FROM eemp.portal_sessions WHERE token_hash = %s;", (token_hash,))
            conn.commit()
        return {"ok": True}
    except Exception:
        return {"ok": True}


# =============================================================================
# LIVE SITE INSPECTION & PORTFOLIO CROSS-PLATFORM SYNERGY
# =============================================================================

ARABIC_CHAR_RE = re.compile(r"[\u0600-\u06FF]")
LATIN_CHAR_RE = re.compile(r"[A-Za-z]")


class _SiteMetaParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.in_title = False
        self.in_heading = False
        self.skip_depth = 0
        self.title_parts: list[str] = []
        self.current_heading: list[str] = []
        self.headings: list[str] = []
        self.text_parts: list[str] = []
        self.meta_description = ""
        self.has_open_graph = False
        self.html_lang = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if t == "html" and not self.html_lang:
            self.html_lang = attr_map.get("lang", "").strip().lower()
        elif t == "title":
            self.in_title = True
        elif t in ("h1", "h2"):
            self.in_heading = True
            self.current_heading = []
        elif t in ("script", "style", "noscript", "svg"):
            self.skip_depth += 1
        elif t == "meta":
            name = attr_map.get("name", "").strip().lower()
            prop = attr_map.get("property", "").strip().lower()
            content = attr_map.get("content", "").strip()
            if name == "description" and content and not self.meta_description:
                self.meta_description = content[:300]
            if prop.startswith("og:") and content:
                self.has_open_graph = True

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "title":
            self.in_title = False
        elif t in ("h1", "h2") and self.in_heading:
            self.in_heading = False
            heading_txt = " ".join("".join(self.current_heading).split())
            if heading_txt and len(self.headings) < 8:
                self.headings.append(heading_txt[:140])
            self.current_heading = []
        elif t in ("script", "style", "noscript", "svg") and self.skip_depth > 0:
            self.skip_depth -= 1

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)
        if self.in_heading:
            self.current_heading.append(data)
        if self.skip_depth == 0 and len(self.text_parts) < 120:
            cleaned = " ".join(data.split())
            if cleaned:
                self.text_parts.append(cleaned)


def _validate_public_http_url(raw_url: str) -> str:
    url = raw_url.strip()
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="Valid http:// or https:// URL is required")
    hostname = parsed.hostname.strip().lower()
    if hostname in ("localhost", "localhost.localdomain") or hostname.endswith(".local"):
        raise HTTPException(status_code=400, detail="Private or local hosts cannot be inspected")
    try:
        addr_infos = socket.getaddrinfo(hostname, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror:
        return url
    for info in addr_infos:
        ip_str = info[4][0]
        try:
            ip_obj = ipaddress.ip_address(ip_str)
            if (
                ip_obj.is_private
                or ip_obj.is_loopback
                or ip_obj.is_link_local
                or ip_obj.is_multicast
                or ip_obj.is_reserved
            ):
                raise HTTPException(status_code=400, detail="Private or loopback IP addresses cannot be inspected")
        except ValueError:
            continue
    return url


def _detect_page_language(html_lang: str, sample_text: str) -> str:
    has_ar = bool(ARABIC_CHAR_RE.search(sample_text))
    has_en = bool(LATIN_CHAR_RE.search(sample_text))
    if has_ar and has_en:
        return "bilingual"
    if has_ar or html_lang.startswith("ar"):
        return "ar"
    if has_en or html_lang.startswith("en"):
        return "en"
    return "unknown"


@app.post("/api/inspect-site")
async def inspect_site(request: Request):
    require_authenticated_scope(request)
    body = await parse_optional_json(request)
    raw_url = body.get("url") if isinstance(body.get("url"), str) else ""
    url = _validate_public_http_url(raw_url)
    has_ssl = url.lower().startswith("https://")
    audited_at = datetime.now(timezone.utc).isoformat()
    started = time.perf_counter()

    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "EEMP-SiteInspector/1.0 (+https://marketing-ye.online)",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ar,en;q=0.9",
        },
        method="GET",
    )
    ssl_ctx = ssl.create_default_context()
    http_status: int | None = None
    reachable = False
    raw_bytes = b""
    content_type = ""
    note: str | None = None

    try:
        with urllib.request.urlopen(req, timeout=5, context=ssl_ctx) as resp:
            http_status = int(getattr(resp, "status", 200))
            reachable = 200 <= http_status < 400
            content_type = (resp.headers.get("Content-Type") or "").lower()
            raw_bytes = resp.read(262_144)
    except urllib.error.HTTPError as err:
        http_status = int(err.code)
        reachable = 200 <= http_status < 400
        content_type = (err.headers.get("Content-Type") or "").lower() if err.headers else ""
        try:
            raw_bytes = err.read(65_536)
        except Exception:
            raw_bytes = b""
        note = f"HTTP {http_status} returned by remote host"
    except Exception as exc:
        note = str(exc)[:220]

    response_time_ms = int(round((time.perf_counter() - started) * 1000))

    page_title = ""
    meta_description = ""
    has_open_graph = False
    headings: list[str] = []
    text_snippet = ""
    detected_language = "unknown"

    if raw_bytes and ("html" in content_type or not content_type or b"<html" in raw_bytes[:512].lower()):
        html_text = raw_bytes.decode("utf-8", errors="ignore")
        parser = _SiteMetaParser()
        try:
            parser.feed(html_text)
        except Exception:
            pass
        page_title = " ".join("".join(parser.title_parts).split())[:180]
        meta_description = parser.meta_description
        has_open_graph = parser.has_open_graph
        headings = parser.headings
        text_snippet = " ".join(parser.text_parts)[:280]
        detected_language = _detect_page_language(
            parser.html_lang,
            f"{page_title} {meta_description} {' '.join(headings)} {text_snippet}",
        )

    audit: dict[str, Any] = {
        "url": url,
        "reachable": reachable,
        "httpStatus": http_status,
        "responseTimeMs": response_time_ms,
        "pageTitle": page_title,
        "metaDescription": meta_description,
        "detectedLanguage": detected_language,
        "headings": headings,
        "textSnippet": text_snippet,
        "hasSsl": has_ssl,
        "hasMetaDescription": bool(meta_description),
        "hasOpenGraph": has_open_graph,
        "auditedAt": audited_at,
    }
    if note:
        audit["note"] = note

    return {"audit": audit}


def _build_deterministic_synergy_report(productions: list[dict[str, str]]) -> dict[str, Any]:
    names = [p["nameEn"] for p in productions] or ["EEMP Portfolio"]
    count = len(names)
    p1 = names[0]
    p2 = names[1] if count > 1 else p1
    p3 = names[2] if count > 2 else p1
    p4 = names[3] if count > 3 else p2
    p5 = names[4] if count > 4 else p3
    p6 = names[5] if count > 5 else p4

    bundles: list[dict[str, Any]] = [
        {
            "bundleName": {
                "en": "Sovereign Supply Chain & Industrial Fleet Stack",
                "ar": "حزمة سلاسل الإمداد والأساطيل الصناعية المتكاملة",
            },
            "platformsInvolved": list(dict.fromkeys([p1, p4, p6])),
            "targetCustomer": {
                "en": "Heavy contractors, industrial groups, wholesale importers, and fleet operators across Yemen & GCC",
                "ar": "شركات المقاولات الكبرى والمجموعات الصناعية والمستوردون ومشغلو أساطيل النقل في اليمن والخليج",
            },
            "valuePitch": {
                "en": f"Connect ERP financial governance ({p1}) with wholesale order flow ({p4}) and freight dispatch ({p6}) under one unified commercial onboarding and ZATCA/IFRS reporting workflow.",
                "ar": f"ربط الحوكمة المالية وأنظمة ERP ({p1}) مع التجارة والجملة ({p4}) وتنسيق الشحن والنقل الثقيل ({p6}) ضمن مسار تشغيلي وتجاري موحد.",
            },
            "whatsappCrossSellEn": f"Hello! Since your team uses {p1}, you can now link wholesale procurement ({p4}) and freight dispatch ({p6}) with a 20% multi-platform bundle credit. Reply YES for a 10-minute walkthrough.",
            "whatsappCrossSellAr": f"مرحباً! لعملاء {p1}، يمكنك الآن ربط المشتريات والتوزيع ({p4}) وتنسيق الشحن والأساطيل ({p6}) بخصم 20% على الباقة الموحدة. أرسل (نعم) لجدولة عرض سريع لمدة 10 دقائق.",
            "estimatedLift": "+24% – 38% Cross-Platform ARPA",
        },
        {
            "bundleName": {
                "en": "Workshop, Parts & Fleet Uptime Ecosystem",
                "ar": "منظومة استمرارية الأساطيل وقطع الغيار والتوريد",
            },
            "platformsInvolved": list(dict.fromkeys([p5, p6, p1])),
            "targetCustomer": {
                "en": "Trucking fleets, heavy machinery owners, quarry operators, and regional maintenance workshops",
                "ar": "ملاك شاحنات النقل والمعدات الثقيلة ومشغلو المحاجر وورش الصيانة الإقليمية",
            },
            "valuePitch": {
                "en": f"Turn every freight operator on {p6} into a recurring buyer on {p5} with automatic spare-parts restock alerts and centralized maintenance cost accounting in {p1}.",
                "ar": f"تحويل كل مشغّل أسطول على {p6} إلى عميل متكرر لقطع الغيار عبر {p5} مع تنبيهات صيانة تلقائية وترحيل محاسبي مباشر في {p1}.",
            },
            "whatsappCrossSellEn": f"Keep your fleet moving with zero downtime: pair {p6} dispatch with instant parts sourcing on {p5}. Priority merchant pricing is active for existing portfolio clients.",
            "whatsappCrossSellAr": f"حافظ على جاهزية أسطولك بدون توقف: اربط عمليات النقل في {p6} مع التوريد الفوري لقطع الغيار في {p5} بأسعار تفضيلية لعملاء المنظومة.",
            "estimatedLift": "+18% – 30% Repeat Order Velocity",
        },
        {
            "bundleName": {
                "en": "Agri-Trade, Venues & Regional B2B Commerce Network",
                "ar": "شبكة التجارة الزراعية والفعاليات والخدمات التجارية الإقليمية",
            },
            "platformsInvolved": list(dict.fromkeys([p2, p3, p4])),
            "targetCustomer": {
                "en": "Agricultural agencies, venue & hospitality operators, diaspora buyers, and city-level distributors",
                "ar": "الوكالات الزراعية ومشغلو القاعات والضيافة والمغتربون والموزعون في المحافظات",
            },
            "valuePitch": {
                "en": f"Share verified merchant directories, bilingual WhatsApp CTWA funnels, and seasonal Ramadan/Eid demand campaigns across {p2}, {p3}, and {p4} to cut blended CAC.",
                "ar": f"مشاركة قواعد التجار الموثقين وحملات واتساب الموسمية في رمضان والأعياد بين {p2} و{p3} و{p4} لخفض تكلفة الاستحواذ الإجمالية.",
            },
            "whatsappCrossSellEn": f"Expanding seasonally? Our unified EEMP merchant desk connects {p2}, {p3}, and {p4} buyers through one verified WhatsApp Business catalog and billing account.",
            "whatsappCrossSellAr": f"استعد لموسم المبيعات عبر مكتب EEMP الموحد الذي يربط عملاء {p2} و{p3} و{p4} في كتالوج واتساب وحساب فوترة موحد.",
            "estimatedLift": "-22% Blended Paid Acquisition CAC",
        },
    ]

    shared_growth_plays = [
        {
            "playTitle": {
                "en": "Unified Bilingual SEO & Cross-Domain Authority Mesh",
                "ar": "شبكة السيو الثنائية والربط المرجعي بين النطاقات",
            },
            "execution": {
                "en": f"Publish bilingual Arabic/English case studies and structured JSON-LD schema linking all {count} live platforms back to EEMP's ecosystem hub with city-level landing pages (Sana'a, Aden, Riyadh, Jeddah).",
                "ar": f"نشر دراسات حالة ثنائية اللغة وبيانات منظمة JSON-LD تربط المنصات الحية ({count} منصات) بصفحات هبوط مخصصة للمدن الرئيسية (صنعاء، عدن، الرياض، جدة).",
            },
            "impact": {
                "en": "2.1x faster organic indexing and stronger institutional domain trust across Yemen & GCC search.",
                "ar": "أرشفة عضوية أسرع بمقدار 2.1x وثقة نطاق أعلى في نتائج البحث باليمن والخليج.",
            },
        },
        {
            "playTitle": {
                "en": "Shared WhatsApp Business CTWA Funnel & CRM Routing",
                "ar": "قمع إعلانات واتساب الموحد وتوجيه العملاء تلقائياً",
            },
            "execution": {
                "en": "Run localized Meta/Snapchat Click-to-WhatsApp ads that qualify B2B intent in 3 automated questions and route leads to the exact tenant sales desk plus a secondary cross-sell offer.",
                "ar": "إطلاق إعلانات ميتا وسناب شات موجهة لواتساب تؤهل احتياج العميل في 3 أسئلة تلقائية وتوجّه الطلب للمنشأة المناسبة مع عرض مكمّل من منصة أخرى.",
            },
            "impact": {
                "en": "+32% lead-to-demo conversion and immediate capture of multi-need enterprise accounts.",
                "ar": "زيادة التحويل إلى عروض تجريبية بنسبة +32% واقتناص حسابات الشركات متعددة الاحتياجات.",
            },
        },
        {
            "playTitle": {
                "en": "Quarterly Executive Retainer & Multi-Tenant Bundle Migration",
                "ar": "ترقية العملاء إلى باقات مؤسسية ربع سنوية متعددة المنصات",
            },
            "execution": {
                "en": "Audit top 20% active tenants every 90 days and pitch a consolidated invoice covering ERP, commerce, logistics, and EEMP managed marketing under one SLA.",
                "ar": "مراجعة أنشط 20% من العملاء كل 90 يوماً وتقديم فاتورة موحدة تشمل أنظمة ERP والتجارة والنقل والتسويق المدار ضمن اتفاقية خدمة واحدة.",
            },
            "impact": {
                "en": "Higher net dollar retention (115%+) and predictable recurring SaaS revenue across the portfolio.",
                "ar": "رفع معدل الاحتفاظ الصافي بالإيرادات فوق 115% وتعزيز استقرار اشتراكات SaaS عبر المحفظة.",
            },
        },
    ]

    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "executiveThesis": {
            "en": f"Operating {count} complementary live platforms ({', '.join(names[:4])}{'...' if count > 4 else ''}) creates a compounding B2B ecosystem moat across Yemen and the GCC. Unifying WhatsApp acquisition, bilingual SEO authority, and cross-platform bundles reduces blended CAC while lifting account lifetime value.",
            "ar": f"تشغيل {count} منصات حية متكاملة يصنع ميزة تنافسية تراكمية في سوق الأعمال باليمن والخليج. توحيد حملات واتساب والسيو الثنائي والباقات المشتركة يخفض تكلفة الاستحواذ ويرفع القيمة الدائمة لكل عميل.",
        },
        "bundles": bundles,
        "sharedGrowthPlays": shared_growth_plays,
    }


def _try_gemini_synergy_report(productions: list[dict[str, str]]) -> dict[str, Any] | None:
    api_key = (os.environ.get("GEMINI_API_KEY") or "").strip()
    if not api_key:
        return None
    prompt = (
        "You are a senior MENA/GCC SaaS growth strategist. Analyze these live platforms and return ONLY valid JSON "
        "matching this exact schema:\n"
        '{"executiveThesis":{"en":"...","ar":"..."},'
        '"bundles":[{"bundleName":{"en":"...","ar":"..."},"platformsInvolved":["..."],'
        '"targetCustomer":{"en":"...","ar":"..."},"valuePitch":{"en":"...","ar":"..."},'
        '"whatsappCrossSellEn":"...","whatsappCrossSellAr":"...","estimatedLift":"..."}],'
        '"sharedGrowthPlays":[{"playTitle":{"en":"...","ar":"..."},'
        '"execution":{"en":"...","ar":"..."},"impact":{"en":"...","ar":"..."}}]}\n'
        f"Provide 3 synergy bundles and 3 sharedGrowthPlays in fluent English and Arabic for:\n{json.dumps(productions, ensure_ascii=False)}"
    )
    endpoint = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.0-flash:generateContent?key={api_key}"
    )
    payload = json.dumps(
        {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "temperature": 0.4,
            },
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        text = (
            raw.get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [{}])[0]
            .get("text", "")
        )
        parsed = json.loads(text)
        if (
            isinstance(parsed, dict)
            and isinstance(parsed.get("executiveThesis"), dict)
            and isinstance(parsed.get("bundles"), list)
            and len(parsed["bundles"]) > 0
            and isinstance(parsed.get("sharedGrowthPlays"), list)
            and len(parsed["sharedGrowthPlays"]) > 0
        ):
            parsed["generatedAt"] = datetime.now(timezone.utc).isoformat()
            return parsed
    except Exception:
        return None
    return None


@app.post("/api/portfolio-synergy")
async def portfolio_synergy(request: Request):
    require_authenticated_scope(request)
    body = await parse_optional_json(request)
    raw_prods = body.get("productions")
    cleaned_prods: list[dict[str, str]] = []
    if isinstance(raw_prods, list):
        for item in raw_prods[:20]:
            if isinstance(item, dict):
                name_en = _clean_str(item.get("nameEn") or item.get("name"), "", 120)
                if not name_en:
                    continue
                cleaned_prods.append(
                    {
                        "nameEn": name_en,
                        "url": _clean_str(item.get("url"), "", 240),
                        "sectorEn": _clean_str(item.get("sectorEn") or item.get("sector"), "Digital Platform", 120),
                        "summaryEn": _clean_str(item.get("summaryEn") or item.get("summary"), "", 320),
                    }
                )

    report = _try_gemini_synergy_report(cleaned_prods) or _build_deterministic_synergy_report(cleaned_prods)
    return {"report": report}
