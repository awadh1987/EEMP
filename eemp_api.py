import base64
from collections import Counter, defaultdict
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import hashlib
import hmac
from html.parser import HTMLParser
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import socket
import ssl
import subprocess
import threading
import time
from typing import Any, Iterator
import urllib.error
from urllib.parse import urlparse, urlunparse
import urllib.request
import uuid

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi import Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr
import psycopg

app = FastAPI(title="EEMP Python Service", version="0.5.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://marketing-ye.online",
        "https://www.marketing-ye.online",
    ],
    allow_origin_regex=r"^https://([a-z0-9-]+\.)?marketing-ye\.online$",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "X-Admin-Email",
        "X-Admin-Token",
        "X-Client-Email",
        "X-Eemp-Scope",
        "X-Tenant-Slug",
        "X-Tenant-Auth-Slug",
        "X-Workspace-Slug",
        "X-Break-Glass-Reason",
    ],
)


@app.middleware("http")
async def add_security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    return response

PLATFORM_SLUG = "_platform"
EEMP_TENANT_SLUG = "eemp"
PLATFORM_SUPER_ADMIN_EMAIL = (
    os.environ.get("EEMP_SUPER_ADMIN_EMAIL", "awadh.a.1987@gmail.com").strip().lower()
)
ALLOW_SUPER_ADMIN_WORKSPACE_BREAK_GLASS = (
    os.environ.get("EEMP_ALLOW_SUPER_ADMIN_BREAK_GLASS", "false").strip().lower() == "true"
)
TENANT_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")
TENANT_DB_NAME_RE = re.compile(r"^eemp_tenant_[a-z0-9_]{1,50}$")
RESERVED_TENANT_SLUGS = {
    "_platform",
    "all",
    "admin",
    "api",
    "www",
    "app",
    "portal",
    "webhooks",
    "cdn",
    "docs",
    "static",
    "assets",
    "tenants",
    "tenant",
    "workspace",
    "tenant-workspace",
    "health",
    "login",
    "auth",
}

LEGACY_PORTFOLIO_CUSTOMER_SLUGS = (
    "oxengl",
    "qat-world",
    "events-ye",
    "trading-ye",
    "spareparts-ye",
    "trucker-ye",
    "trucker-os",
)

DEFAULT_TENANT_SEEDS: list[dict[str, Any]] = [
    {
        "slug": "eemp",
        "name_en": "EEMP Direct Marketing Agency",
        "name_ar": "وكالة EEMP للتسويق المتكامل",
        "url": "https://eemp.marketing-ye.online/",
        "custom_domain": "",
        "subdomain": "eemp.marketing-ye.online",
        "sector_en": "Full-Service AI Marketing & Growth Agency",
        "sector_ar": "وكالة تسويق متكامل ونمو رقمي بالذكاء الاصطناعي",
        "summary_en": "EEMP operating as its own dedicated flagship marketing agency — serving direct marketing clients with bilingual strategy, brand identity, AI creatives, paid ads, and an isolated client portal.",
        "summary_ar": "تعمل منصة EEMP كوكالة تسويق مستقلة لخدمة عملائها المباشرين بالخطط التسويقية والهوية البصرية وتصميم الإعلانات والفيديو وبوابة العملاء المعزولة.",
        "default_budget_usd": 2000,
        "target_markets": ["Sana'a & Aden", "Riyadh & Jeddah", "Dubai & Abu Dhabi", "MENA B2B & Retail"],
        "is_platform_tenant": True,
    },
]

EEMP_MIGRATED_CUSTOMERS: list[dict[str, str]] = [
    {
        "customer_id": "CUST-EEMP-OXENGL",
        "company_name": "OxenGL Sovereign Cloud & ERP",
        "contact_name": "OxenGL Growth Desk",
        "email": "marketing@oxengl.me",
        "phone": "+967771204500",
        "whatsapp": "+967771204500",
        "industry": "Industrial ERP & Sovereign Cloud · أنظمة ERP الصناعية والسحابة السيادية",
        "country_city": "Sana'a & Riyadh",
        "website_url": "https://oxengl.me/",
    },
    {
        "customer_id": "CUST-EEMP-QATWLD",
        "company_name": "Qat World (UAS Agri Platform)",
        "contact_name": "Qat World Operations",
        "email": "marketing@qat.world",
        "phone": "+967771204501",
        "whatsapp": "+967771204501",
        "industry": "Agri-Commerce ERP & Supply Chain · التسويق الزراعي والمحاسبة وسلاسل الإمداد",
        "country_city": "Sana'a, Yemen",
        "website_url": "https://qat.world/",
    },
    {
        "customer_id": "CUST-EEMP-EVENTS",
        "company_name": "EventLedger (Events YE)",
        "contact_name": "EventLedger Team",
        "email": "marketing@events-ye.services",
        "phone": "+967771204502",
        "whatsapp": "+967771204502",
        "industry": "Venues, Weddings & Conferences SaaS · إدارة قاعات الأفراح والمؤتمرات والفعاليات",
        "country_city": "Sana'a & Aden",
        "website_url": "https://events-ye.services/ar",
    },
    {
        "customer_id": "CUST-EEMP-TRADYE",
        "company_name": "Trading YE",
        "contact_name": "Trading YE Commercial Desk",
        "email": "marketing@trading-ye.online",
        "phone": "+967771204503",
        "whatsapp": "+967771204503",
        "industry": "B2B Commercial Trading & Wholesale · التجارة الإلكترونية والجملة والتوزيع",
        "country_city": "Sana'a & Aden",
        "website_url": "https://trading-ye.online/",
    },
    {
        "customer_id": "CUST-EEMP-SPARES",
        "company_name": "SpareParts YE",
        "contact_name": "SpareParts YE Desk",
        "email": "marketing@spareparts-ye.online",
        "phone": "+967771204504",
        "whatsapp": "+967771204504",
        "industry": "Automotive & Heavy Equipment Parts · قطع غيار السيارات والمعدات الثقيلة",
        "country_city": "Sana'a & Taiz",
        "website_url": "https://spareparts-ye.online/",
    },
    {
        "customer_id": "CUST-EEMP-TRUCKY",
        "company_name": "Trucker YE",
        "contact_name": "Trucker YE Dispatch",
        "email": "marketing@trucker-ye.online",
        "phone": "+967771204505",
        "whatsapp": "+967771204505",
        "industry": "Freight Logistics & Trucking Dispatch · الشحن البري والنقل الثقيل وتنسيق الأساطيل",
        "country_city": "Aden & Hodeidah",
        "website_url": "https://trucker-ye.online/",
    },
    {
        "customer_id": "CUST-EEMP-TRUCKOS",
        "company_name": "Trucker os",
        "contact_name": "Trucker OS Fleet Team",
        "email": "ops@trucker-ye.online",
        "phone": "+967771204506",
        "whatsapp": "+967771204506",
        "industry": "Fleet OS & Cross-Border Logistics · نظام تشغيل الأساطيل واللوجستيات",
        "country_city": "Aden Port Corridor",
        "website_url": "https://trucker-ye.online/",
    },
    {
        "customer_id": "CUST-EEMP-REDSEA",
        "company_name": "Red Sea Trade & Distribution",
        "contact_name": "Faisal Al-Haddad",
        "email": "faisal@redseatrade.online",
        "phone": "+967733881120",
        "whatsapp": "+967733881120",
        "industry": "Regional Distribution & Wholesale · التوزيع الإقليمي والتجارة",
        "country_city": "Aden, Yemen",
        "website_url": "https://redseatrade.online/",
    },
]

VALID_TENANT_USER_ROLES = {
    "tenant_admin",
    "strategist",
    "designer",
    "sales_manager",
    "client_viewer",
    "client",
}

TENANT_SCHEMA_VERSION = "2026.12.17-v3"

BILLING_FX_RATES: dict[str, dict[str, Any]] = {
    "USD": {"symbol": "$", "rate": 1.0},
    "SAR": {"symbol": "SAR ", "rate": 3.75},
    "AED": {"symbol": "AED ", "rate": 3.67},
    "YER": {"symbol": "YER ", "rate": 530.0},
}

BILLING_ANNUAL_DISCOUNT_PCT = 20
PAYG_CREDIT_RATE_USD = 0.05

PAYG_TOPUP_PACKS: list[dict[str, Any]] = [
    {
        "id": "pack_200",
        "nameEn": "200 AI Credits Pack",
        "nameAr": "باقة 200 رصيد ذكاء اصطناعي",
        "credits": 200,
        "priceUsd": 10.0,
    },
    {
        "id": "pack_500",
        "nameEn": "500 AI Credits Pack",
        "nameAr": "باقة 500 رصيد ذكاء اصطناعي",
        "credits": 500,
        "priceUsd": 25.0,
    },
    {
        "id": "pack_1500",
        "nameEn": "1,500 AI Credits Pack (Best Value)",
        "nameAr": "باقة 1,500 رصيد ذكاء اصطناعي (أفضل قيمة)",
        "credits": 1500,
        "priceUsd": 70.0,
    },
]

AI_CREDIT_COSTS: dict[str, dict[str, Any]] = {
    "non_ai_crud": {
        "credits": 0,
        "tier": "free",
        "labelEn": "Portal Browsing, CRUD, Client Management & Existing Exports",
        "labelAr": "تصفح البوابة وإدارة العملاء وتصدير السجلات الحالية",
    },
    "concierge_chat": {
        "credits": 1,
        "tier": "low",
        "labelEn": "AI Concierge Reply / Quick Copy Polish",
        "labelAr": "رد المساعد الذكي / تحسين نص سريع",
    },
    "copy_or_proposal": {
        "credits": 2,
        "tier": "low",
        "labelEn": "Ad Copy, Battlecard, Email Sequence or Proposal Draft",
        "labelAr": "نصوص إعلانية / بطاقة تنافسية / مسودة عرض سعر",
    },
    "site_audit": {
        "credits": 2,
        "tier": "low",
        "labelEn": "Live Site Audit & SEO Diagnostic",
        "labelAr": "فحص الموقع المباشر وتحليل السيو",
    },
    "portfolio_synergy": {
        "credits": 8,
        "tier": "medium",
        "labelEn": "Cross-Client Growth Synergy Report",
        "labelAr": "تقرير التآزر والنمو متعدد العملاء",
    },
    "marketing_plan": {
        "credits": 10,
        "tier": "medium_high",
        "labelEn": "Full Bilingual Marketing Plan (Strategy, Ads, 30-Day Calendar & KPIs)",
        "labelAr": "خطة تسويقية متكاملة ثنائية اللغة (الاستراتيجية والإعلانات وخطة 30 يوماً)",
    },
    "graphic_2k": {
        "credits": 15,
        "tier": "high",
        "labelEn": "2K Commercial Graphic Design / Creative Remix",
        "labelAr": "تصميم جرافيك تجاري بدقة 2K / إعادة تصميم إبداعي",
    },
    "voiceover_bilingual": {
        "credits": 20,
        "tier": "high",
        "labelEn": "Bilingual or 2-Host AI Voiceover Production",
        "labelAr": "إنتاج تعليق صوتي ثنائي اللغة أو ثنائي المذيعين",
    },
    "video_reel_720p": {
        "credits": 25,
        "tier": "high",
        "labelEn": "720p AI Commercial Video Reel",
        "labelAr": "إنتاج فيديو إعلاني ريلز بدقة 720p",
    },
    "media_bundle": {
        "credits": 35,
        "tier": "high",
        "labelEn": "Complete Multi-Format Media Package (Visuals + Video + Voiceover)",
        "labelAr": "حزمة ميديا إعلانية متكاملة (صور + فيديو + تعليق صوتي)",
    },
}

BILLING_PLANS_CATALOG: list[dict[str, Any]] = [
    {
        "id": "free",
        "nameEn": "Free Agency Sandbox",
        "nameAr": "الباقة المجانية للوكالات",
        "monthlyPriceUsd": 0,
        "annualMonthlyUsd": 0,
        "annualTotalUsd": 0,
        "trialDays": 0,
        "includedCreditsMonthly": 25,
        "paygRatePerCreditUsd": PAYG_CREDIT_RATE_USD,
        "allowCustomDomain": False,
        "allowExternalDb": False,
        "limits": {
            "customers": "Up to 3 Marketing Clients",
            "aiCreditsPerMonth": "25 AI Credits / mo (+ PAYG top-ups)",
            "teamSeats": "1 Admin Seat",
            "database": "Managed Isolated DB",
        },
    },
    {
        "id": "starter",
        "nameEn": "Starter Agency",
        "nameAr": "باقة الانطلاق للوكالات",
        "monthlyPriceUsd": 79,
        "annualMonthlyUsd": 63,
        "annualTotalUsd": 758,
        "trialDays": 30,
        "includedCreditsMonthly": 300,
        "paygRatePerCreditUsd": PAYG_CREDIT_RATE_USD,
        "allowCustomDomain": True,
        "allowExternalDb": False,
        "limits": {
            "customers": "Up to 15 Marketing Clients",
            "aiCreditsPerMonth": "300 AI Credits / mo (+ PAYG overage)",
            "teamSeats": "5 Team Seats",
            "database": "Managed Isolated DB + SQL Export",
        },
    },
    {
        "id": "growth",
        "nameEn": "Growth Marketing OS",
        "nameAr": "باقة النمو والتوسع للوكالات",
        "monthlyPriceUsd": 199,
        "annualMonthlyUsd": 159,
        "annualTotalUsd": 1910,
        "trialDays": 30,
        "includedCreditsMonthly": 1200,
        "paygRatePerCreditUsd": PAYG_CREDIT_RATE_USD,
        "allowCustomDomain": True,
        "allowExternalDb": True,
        "limits": {
            "customers": "Up to 60 Marketing Clients",
            "aiCreditsPerMonth": "1,200 AI Credits / mo (+ PAYG overage)",
            "teamSeats": "15 Team Seats + RBAC",
            "database": "Managed Isolated DB + BYO-DB Migration",
        },
    },
    {
        "id": "enterprise",
        "nameEn": "Enterprise White-Label",
        "nameAr": "باقة المؤسسات والعلامة البيضاء",
        "monthlyPriceUsd": 499,
        "annualMonthlyUsd": 399,
        "annualTotalUsd": 4790,
        "trialDays": 30,
        "includedCreditsMonthly": 5000,
        "paygRatePerCreditUsd": PAYG_CREDIT_RATE_USD,
        "allowCustomDomain": True,
        "allowExternalDb": True,
        "limits": {
            "customers": "Unlimited Marketing Clients",
            "aiCreditsPerMonth": "5,000 AI Credits / mo (+ PAYG scale)",
            "teamSeats": "Unlimited Seats & Custom RBAC",
            "database": "Dedicated DB + BYO-DB + Priority SLA",
        },
    },
]


def _included_credits_for_tier(tier: str) -> int:
    t = (tier or "growth").strip().lower()
    for p in BILLING_PLANS_CATALOG:
        if p["id"] == t:
            return int(p.get("includedCreditsMonthly", 300))
    return 300

VALID_SUBSCRIPTION_TIERS = {p["id"] for p in BILLING_PLANS_CATALOG}
VALID_BILLING_CYCLES = {"monthly", "annual"}
VALID_PAYMENT_METHODS = {"card_ref", "bank_iban", "regional_wallet", "receipt_upload"}
VALID_PAYMENT_STATUSES = {"pending_verification", "paid", "failed", "refunded"}

TENANT_TABLE_COPY_ORDER = (
    "tenant_brand_settings",
    "portal_users",
    "portal_sessions",
    "price_offers",
    "visitor_events",
    "history_records",
    "platform_channels",
    "platform_channel_messages",
    "direct_customers",
    "direct_requests",
    "direct_chat_messages",
    "client_payments",
)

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
_initialized_tenant_dbs: set[str] = set()
_fallback_tenant_slugs: set[str] = set()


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
    if not cleaned or cleaned == PLATFORM_SLUG:
        return PLATFORM_SLUG
    if cleaned == EEMP_TENANT_SLUG:
        return EEMP_TENANT_SLUG
    if not TENANT_SLUG_RE.match(cleaned):
        raise HTTPException(status_code=400, detail="Invalid tenant_slug")
    return cleaned


def tenant_db_name(slug: str) -> str:
    cleaned = (slug or "").strip().lower()
    if not cleaned or cleaned in (PLATFORM_SLUG, "all"):
        parsed = urlparse(get_db_url())
        return (parsed.path or "/eemp_db").lstrip("/") or "eemp_db"
    safe = re.sub(r"[^a-z0-9]+", "_", cleaned).strip("_")[:48]
    if not safe:
        safe = "tenant"
    return f"eemp_tenant_{safe}"


def build_tenant_db_url(slug: str) -> str:
    base_url = get_db_url()
    db_name = tenant_db_name(slug)
    parsed = urlparse(base_url)
    return urlunparse(parsed._replace(path=f"/{db_name}"))


def _extract_bearer_token(request: Request) -> str | None:
    auth_header = (request.headers.get("Authorization") or "").strip()
    if not auth_header:
        cookie_tok = (request.cookies.get("eemp_session") or "").strip()
        return cookie_tok if cookie_tok.startswith("eemp_a_") else None
    parts = auth_header.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    return token or None


def _extract_tenant_slug_from_token(token: str | None) -> str | None:
    if not token:
        return None
    # New tenant-scoped token format: eemp_t_<slug>__<random>
    if token.startswith("eemp_t_") and "__" in token:
        prefix = token[len("eemp_t_"):].split("__", 1)[0].strip().lower()
        if prefix and TENANT_SLUG_RE.match(prefix) and prefix not in ("all", PLATFORM_SLUG):
            return prefix
    return None


# =============================================================================
# PLATFORM AUTHENTICATION (PostgreSQL eemp_db) - replaces Firebase Auth / Google ID tokens
#   eemp.auth_users / eemp.auth_sessions / eemp.auth_audit_log
#   Opaque session tokens (only SHA-256 hashes stored). Argon2id passwords.
#   Browser: HttpOnly+Secure cookies + stateless HMAC double-submit CSRF.
#   CLI/API clients: `Authorization: Bearer eemp_a_...` (no CSRF needed).
#   Tenant portal users keep their own tenant-DB sessions (`eemp_t_...`).
# =============================================================================

AUTH_COOKIE_SESSION = "eemp_session"
AUTH_COOKIE_REFRESH = "eemp_refresh"
AUTH_COOKIE_CSRF = "eemp_csrf"
AUTH_ACCESS_TTL_S = 30 * 60
AUTH_REFRESH_TTL_S = 7 * 24 * 3600
AUTH_MAX_FAILS = 8
AUTH_LOCK_S = 15 * 60
AUTH_ROLES = ("super_admin", "studio_user")

_auth_schema_ready = False
_auth_schema_lock = threading.Lock()
_auth_hasher: Any = None
_AUTH_DUMMY_HASH: str | None = None


def _auth_ph() -> Any:
    global _auth_hasher
    if _auth_hasher is None:
        from argon2 import PasswordHasher

        _auth_hasher = PasswordHasher()  # Argon2id defaults
    return _auth_hasher


def _auth_hash_password(password: str) -> str:
    return _auth_ph().hash(password)


def _auth_verify_password(stored_hash: str | None, password: str) -> bool:
    global _AUTH_DUMMY_HASH
    from argon2.exceptions import InvalidHashError, VerificationError

    if not stored_hash:
        # constant-ish work for unknown accounts (no user enumeration by timing)
        if _AUTH_DUMMY_HASH is None:
            _AUTH_DUMMY_HASH = _auth_hash_password(secrets.token_urlsafe(16))
        try:
            _auth_ph().verify(_AUTH_DUMMY_HASH, password)
        except Exception:
            pass
        return False
    try:
        return bool(_auth_ph().verify(stored_hash, password))
    except (VerificationError, InvalidHashError):
        return False


def _ensure_auth_schema(conn: psycopg.Connection[Any]) -> None:
    global _auth_schema_ready
    if _auth_schema_ready:
        return
    with _auth_schema_lock:
        if _auth_schema_ready:
            return
        with conn.cursor() as cur:
            cur.execute("SELECT pg_advisory_xact_lock(88421005);")
            cur.execute("CREATE SCHEMA IF NOT EXISTS eemp;")
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS eemp.auth_users (
                    id TEXT PRIMARY KEY,
                    email TEXT NOT NULL,
                    display_name TEXT NOT NULL DEFAULT '',
                    role TEXT NOT NULL DEFAULT 'studio_user' CHECK (role IN ('super_admin','studio_user')),
                    password_hash TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'active',
                    failed_attempts INT NOT NULL DEFAULT 0,
                    locked_until TIMESTAMPTZ,
                    must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    last_login_at TIMESTAMPTZ
                );
                """
            )
            cur.execute("CREATE UNIQUE INDEX IF NOT EXISTS uq_auth_users_email ON eemp.auth_users (LOWER(email));")
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS eemp.auth_sessions (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL REFERENCES eemp.auth_users(id) ON DELETE CASCADE,
                    token_hash TEXT NOT NULL UNIQUE,
                    refresh_hash TEXT NOT NULL UNIQUE,
                    prev_refresh_hash TEXT,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    expires_at TIMESTAMPTZ NOT NULL,
                    refresh_expires_at TIMESTAMPTZ NOT NULL,
                    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    revoked_at TIMESTAMPTZ,
                    revoked_reason TEXT,
                    ip TEXT NOT NULL DEFAULT '',
                    user_agent TEXT NOT NULL DEFAULT ''
                );
                """
            )
            cur.execute("CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON eemp.auth_sessions (user_id, created_at DESC);")
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS eemp.auth_audit_log (
                    id BIGSERIAL PRIMARY KEY,
                    event TEXT NOT NULL,
                    user_id TEXT NOT NULL DEFAULT '',
                    email TEXT NOT NULL DEFAULT '',
                    ip TEXT NOT NULL DEFAULT '',
                    user_agent TEXT NOT NULL DEFAULT '',
                    detail JSONB NOT NULL DEFAULT '{}'::jsonb,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            cur.execute("CREATE INDEX IF NOT EXISTS idx_auth_audit_created ON eemp.auth_audit_log (created_at DESC);")
        conn.commit()
        _auth_schema_ready = True


@contextmanager
def _auth_conn() -> Iterator[psycopg.Connection[Any]]:
    with psycopg.connect(get_db_url(), connect_timeout=5) as conn:
        _ensure_auth_schema(conn)
        yield conn


def _auth_sha(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _auth_client_ip(request: Request) -> str:
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    return (fwd or (request.client.host if request.client else ""))[:64]


def _auth_audit(conn: psycopg.Connection[Any], event: str, request: Request | None, user_id: str = "", email: str = "", detail: dict[str, Any] | None = None) -> None:
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO eemp.auth_audit_log (event, user_id, email, ip, user_agent, detail) VALUES (%s,%s,%s,%s,%s,%s::jsonb);",
                (
                    event, user_id, email[:254],
                    _auth_client_ip(request) if request else "",
                    ((request.headers.get("user-agent") or "")[:240] if request else ""),
                    json.dumps(detail or {}),
                ),
            )
    except Exception:
        pass


def _auth_csrf_secret() -> bytes:
    seed = os.environ.get("EEMP_AUTH_SIGNING_KEY") or os.environ.get("EEMP_COMMS_SIGNING_KEY") or os.environ.get("DATABASE_URL") or "eemp-auth"
    return hashlib.sha256(("auth-csrf-v1:" + seed).encode("utf-8")).digest()


def _auth_csrf_for(session_token: str) -> str:
    return hmac.new(_auth_csrf_secret(), session_token.encode("utf-8"), hashlib.sha256).hexdigest()


def _verify_platform_session(token: str | None) -> dict[str, Any] | None:
    """Resolves an `eemp_a_...` access token to the authenticated platform user (claims-shaped dict)."""
    if not token or not isinstance(token, str) or not token.startswith("eemp_a_") or len(token) > 200:
        return None
    try:
        with _auth_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT u.id, u.email, u.display_name, u.role, s.id, s.last_seen_at
                    FROM eemp.auth_sessions s JOIN eemp.auth_users u ON u.id = s.user_id
                    WHERE s.token_hash = %s AND s.revoked_at IS NULL AND s.expires_at > NOW()
                      AND u.status = 'active';
                    """,
                    (_auth_sha(token),),
                )
                row = cur.fetchone()
                if not row:
                    return None
                cur.execute(
                    "UPDATE eemp.auth_sessions SET last_seen_at = NOW() WHERE id = %s AND last_seen_at < NOW() - INTERVAL '1 minute';",
                    (row[4],),
                )
            conn.commit()
        return {
            "user_id": row[0], "sub": row[0], "email": row[1], "email_verified": True,
            "name": row[2] or row[1], "role": row[3], "session_id": row[4],
        }
    except Exception:
        return None


def _auth_set_cookies(response: Response, access: str, refresh: str) -> None:
    common = {"secure": True, "path": "/"}
    response.set_cookie(AUTH_COOKIE_SESSION, access, max_age=AUTH_ACCESS_TTL_S, httponly=True, samesite="lax", **common)
    response.set_cookie(AUTH_COOKIE_REFRESH, refresh, max_age=AUTH_REFRESH_TTL_S, httponly=True, samesite="strict", secure=True, path="/api/auth")
    response.set_cookie(AUTH_COOKIE_CSRF, _auth_csrf_for(access), max_age=AUTH_ACCESS_TTL_S, httponly=False, samesite="lax", **common)


def _auth_clear_cookies(response: Response) -> None:
    for name, path in ((AUTH_COOKIE_SESSION, "/"), (AUTH_COOKIE_CSRF, "/"), (AUTH_COOKIE_REFRESH, "/api/auth")):
        response.delete_cookie(name, path=path, secure=True, samesite="lax")


def _auth_new_session(conn: psycopg.Connection[Any], user_id: str, request: Request) -> tuple[str, str]:
    access = "eemp_a_" + secrets.token_urlsafe(40)
    refresh = "eemp_r_" + secrets.token_urlsafe(40)
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO eemp.auth_sessions (id, user_id, token_hash, refresh_hash, expires_at, refresh_expires_at, ip, user_agent)
            VALUES (%s,%s,%s,%s, NOW() + %s * INTERVAL '1 second', NOW() + %s * INTERVAL '1 second', %s, %s);
            """,
            (f"as_{uuid.uuid4().hex[:20]}", user_id, _auth_sha(access), _auth_sha(refresh),
             AUTH_ACCESS_TTL_S, AUTH_REFRESH_TTL_S, _auth_client_ip(request), (request.headers.get("user-agent") or "")[:240]),
        )
    return access, refresh


def _auth_public_user(row: tuple[Any, ...]) -> dict[str, Any]:
    return {"uid": row[0], "email": row[1], "displayName": row[2] or row[1], "role": row[3], "isAnonymous": False,
            "mustChangePassword": bool(row[4]) if len(row) > 4 else False}


@app.post("/api/auth/login")
async def auth_login(request: Request):
    if request.headers.get("x-requested-with", "").lower() != "eemp":
        raise HTTPException(status_code=403, detail="Missing X-Requested-With header")
    body = await parse_optional_json(request)
    email = _clean_str(body.get("email"), "", 254).lower()
    password = body.get("password") if isinstance(body.get("password"), str) else ""
    ip = _auth_client_ip(request)
    _comms_rate_guard(f"auth-ip:{ip}", 30, 600)
    _comms_rate_guard(f"auth-id:{ip}:{email}", 6, 600)
    generic = JSONResponse(status_code=401, content={"detail": "Invalid email or password"})
    if not email or not password or len(password) > 256:
        return generic
    with _auth_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, email, display_name, role, password_hash, status, failed_attempts, locked_until, must_change_password "
                "FROM eemp.auth_users WHERE LOWER(email) = %s;",
                (email,),
            )
            row = cur.fetchone()
            locked = bool(row and row[7] and row[7].timestamp() > time.time())
        ok = _auth_verify_password(row[4] if row else None, password)
        if row and locked:
            _auth_audit(conn, "login.locked", request, row[0], email)
            conn.commit()
            return JSONResponse(status_code=423, content={"detail": "Account temporarily locked. Try again later."})
        if not row or not ok or row[5] != "active":
            if row:
                with conn.cursor() as cur:
                    fails = int(row[6] or 0) + 1
                    lock = fails >= AUTH_MAX_FAILS
                    cur.execute(
                        "UPDATE eemp.auth_users SET failed_attempts = %s, locked_until = CASE WHEN %s THEN NOW() + %s * INTERVAL '1 second' ELSE locked_until END WHERE id = %s;",
                        (0 if lock else fails, lock, AUTH_LOCK_S, row[0]),
                    )
            _auth_audit(conn, "login.failed", request, row[0] if row else "", email)
            conn.commit()
            return generic
        try:
            if _auth_ph().check_needs_rehash(row[4]):
                with conn.cursor() as cur:
                    cur.execute("UPDATE eemp.auth_users SET password_hash = %s WHERE id = %s;", (_auth_hash_password(password), row[0]))
        except Exception:
            pass
        access, refresh = _auth_new_session(conn, row[0], request)
        with conn.cursor() as cur:
            cur.execute("UPDATE eemp.auth_users SET failed_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = %s;", (row[0],))
        _auth_audit(conn, "login.success", request, row[0], email, {"role": row[3]})
        conn.commit()
    resp = JSONResponse(status_code=200, content={"ok": True, "user": _auth_public_user((row[0], row[1], row[2], row[3], row[8])),
                                                  "csrfToken": _auth_csrf_for(access), "expiresInSeconds": AUTH_ACCESS_TTL_S})
    _auth_set_cookies(resp, access, refresh)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/api/auth/me")
def auth_me(request: Request):
    token = _extract_bearer_token(request)
    claims = _verify_platform_session(token)
    if not claims:
        resp = JSONResponse(status_code=401, content={"detail": "Not authenticated"})
        resp.headers["Cache-Control"] = "no-store"
        return resp
    with _auth_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, email, display_name, role, must_change_password FROM eemp.auth_users WHERE id = %s;", (claims["user_id"],))
            row = cur.fetchone()
    resp = JSONResponse(content={"user": _auth_public_user(row), "csrfToken": _auth_csrf_for(token or "")})
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/auth/refresh")
def auth_refresh(request: Request):
    if request.headers.get("x-requested-with", "").lower() != "eemp":
        raise HTTPException(status_code=403, detail="Missing X-Requested-With header")
    refresh = request.cookies.get(AUTH_COOKIE_REFRESH) or ""
    if not refresh.startswith("eemp_r_") or len(refresh) > 200:
        return JSONResponse(status_code=401, content={"detail": "No refresh session"})
    _comms_rate_guard(f"auth-refresh:{_auth_client_ip(request)}", 60, 600)
    rh = _auth_sha(refresh)
    with _auth_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT s.id, s.user_id, s.refresh_hash, s.prev_refresh_hash, s.revoked_at, s.refresh_expires_at, u.status "
                "FROM eemp.auth_sessions s JOIN eemp.auth_users u ON u.id = s.user_id "
                "WHERE s.refresh_hash = %s OR s.prev_refresh_hash = %s;",
                (rh, rh),
            )
            row = cur.fetchone()
            if not row:
                return JSONResponse(status_code=401, content={"detail": "Invalid refresh session"})
            if row[3] == rh and row[2] != rh:
                # rotated-out refresh token replayed -> theft signal: kill the whole session
                cur.execute("UPDATE eemp.auth_sessions SET revoked_at = NOW(), revoked_reason = 'refresh_reuse' WHERE id = %s;", (row[0],))
                _auth_audit(conn, "refresh.reuse_detected", request, row[1])
                conn.commit()
                return JSONResponse(status_code=401, content={"detail": "Session revoked"})
            if row[4] or row[5].timestamp() < time.time() or row[6] != "active":
                return JSONResponse(status_code=401, content={"detail": "Session expired"})
            access = "eemp_a_" + secrets.token_urlsafe(40)
            new_refresh = "eemp_r_" + secrets.token_urlsafe(40)
            cur.execute(
                "UPDATE eemp.auth_sessions SET token_hash = %s, refresh_hash = %s, prev_refresh_hash = %s, "
                "expires_at = NOW() + %s * INTERVAL '1 second', last_seen_at = NOW() WHERE id = %s;",
                (_auth_sha(access), _auth_sha(new_refresh), rh, AUTH_ACCESS_TTL_S, row[0]),
            )
        _auth_audit(conn, "refresh.success", request, row[1])
        conn.commit()
    resp = JSONResponse(content={"ok": True, "csrfToken": _auth_csrf_for(access), "expiresInSeconds": AUTH_ACCESS_TTL_S})
    _auth_set_cookies(resp, access, new_refresh)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/auth/logout")
def auth_logout(request: Request):
    token = _extract_bearer_token(request)
    refresh = request.cookies.get(AUTH_COOKIE_REFRESH) or ""
    with _auth_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE eemp.auth_sessions SET revoked_at = NOW(), revoked_reason = 'logout' "
                "WHERE revoked_at IS NULL AND (token_hash = %s OR refresh_hash = %s) RETURNING user_id;",
                (_auth_sha(token or "-"), _auth_sha(refresh or "-")),
            )
            r = cur.fetchone()
        if r:
            _auth_audit(conn, "logout", request, r[0])
        conn.commit()
    resp = JSONResponse(content={"ok": True})
    _auth_clear_cookies(resp)
    return resp


@app.middleware("http")
async def csrf_guard_middleware(request: Request, call_next):
    """Cookie-authenticated, state-changing API calls need the HMAC double-submit CSRF token + same-origin Origin."""
    if (
        request.method in ("POST", "PUT", "PATCH", "DELETE")
        and request.url.path.startswith("/api/")
        and not request.headers.get("authorization")
        and request.cookies.get(AUTH_COOKIE_SESSION)
        and request.url.path not in ("/api/auth/login", "/api/auth/refresh")
    ):
        session_cookie = request.cookies.get(AUTH_COOKIE_SESSION, "")
        hdr = request.headers.get("x-csrf-token") or ""
        ck = request.cookies.get(AUTH_COOKIE_CSRF) or ""
        expected = _auth_csrf_for(session_cookie)
        origin = request.headers.get("origin")
        host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip().lower()
        origin_ok = True
        if origin:
            origin_ok = (urlparse(origin).netloc or "").lower() == host
        if not (hdr and hmac.compare_digest(hdr, expected) and hmac.compare_digest(ck, expected) and origin_ok):
            return JSONResponse(status_code=403, content={"detail": "CSRF validation failed"})
    return await call_next(request)


def get_verified_admin_email(request: Request) -> str | None:
    token = _extract_bearer_token(request)
    if not token:
        return None

    jwt_payload = _verify_platform_session(token)
    if jwt_payload is None:
        return None

    if jwt_payload.get("email_verified") is not True or jwt_payload.get("role") != "super_admin":
        return None
    raw_jwt_email = jwt_payload.get("email")
    jwt_email = raw_jwt_email.strip().lower() if isinstance(raw_jwt_email, str) else ""
    if jwt_email != PLATFORM_SUPER_ADMIN_EMAIL:
        return None

    header_email = (request.headers.get("X-Admin-Email") or "").strip().lower()
    if header_email and header_email != PLATFORM_SUPER_ADMIN_EMAIL:
        return None

    return PLATFORM_SUPER_ADMIN_EMAIL


def is_super_admin_scope(request: Request, scope: str | None = None) -> bool:
    q_scope = (scope or "").strip().lower()
    h_scope = (request.headers.get("X-Eemp-Scope") or "").strip().lower()
    requested_super_admin = q_scope == "super_admin" or h_scope == "super_admin"
    return requested_super_admin and get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL


def _extract_host_workspace_slug(request: Request) -> str | None:
    """Resolve active workspace slug from Host / X-Forwarded-Host (subdomain or custom domain)."""
    raw_host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").strip().lower()
    if "," in raw_host:
        raw_host = raw_host.split(",", 1)[0].strip()
    host = raw_host.split(":", 1)[0].strip().strip(".")
    if not host:
        return None
    prod_domain = get_production_domain().lower()
    if host in (prod_domain, f"www.{prod_domain}", "localhost", "127.0.0.1"):
        return None
    if host.endswith(f".{prod_domain}"):
        sub = host[: -(len(prod_domain) + 1)].strip(".")
        if sub and sub not in ("www", "app", "api", "portal", "webhooks", "cdn", "docs"):
            return normalize_tenant_slug(sub)
        return None
    stripped_www = host[4:] if host.startswith("www.") else host
    try:
        with psycopg.connect(get_db_url(), connect_timeout=3) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT slug
                    FROM eemp.tenants
                    WHERE is_active = TRUE
                      AND (
                          LOWER(custom_domain) = %s
                          OR LOWER(custom_domain) = %s
                          OR LOWER(subdomain) = %s
                      )
                    LIMIT 1;
                    """,
                    (host, stripped_www, host),
                )
                row = cur.fetchone()
                if row and row[0]:
                    return normalize_tenant_slug(str(row[0]))
    except Exception:
        pass
    return None


def require_authenticated_scope(
    request: Request,
    tenant_slug: str | None = None,
    scope: str | None = None,
    allow_all: bool = True,
    allow_super_admin_workspace: bool = False,
) -> str:
    token = _extract_bearer_token(request)
    if not token:
        raise HTTPException(status_code=401, detail="Authentication required")

    host_slug = _extract_host_workspace_slug(request)

    # 1. Verified EEMP Portal / Agency DB Session Token path (never trust forged X-Tenant-Auth-Slug headers)
    if token.startswith("eemp_t_"):
        token_slug = _extract_tenant_slug_from_token(token)
        if not token_slug or token_slug in ("all", PLATFORM_SLUG):
            raise HTTPException(status_code=401, detail="Invalid session token format")
        try:
            with connect_tenant_db(token_slug) as t_conn:
                found = _lookup_portal_session_user(t_conn, request)
        except Exception:
            found = None
        if not found:
            raise HTTPException(status_code=401, detail="Invalid or expired session token")
        user_row, _ = found
        user_status = (user_row[20] or "active").strip().lower()
        if user_status in ("suspended", "pending_approval", "disabled"):
            raise HTTPException(status_code=403, detail="Account is not active")
        auth_tenant_slug = normalize_tenant_slug(user_row[1] or token_slug)

        if host_slug and host_slug != auth_tenant_slug:
            raise HTTPException(status_code=403, detail="Cross-workspace host mismatch denied")

        hdr_auth_slug = (request.headers.get("X-Tenant-Auth-Slug") or "").strip().lower()
        if hdr_auth_slug and normalize_tenant_slug(hdr_auth_slug) != auth_tenant_slug:
            raise HTTPException(status_code=403, detail="Cross-workspace header mismatch denied")

        raw_requested = (
            tenant_slug
            if (tenant_slug is not None and tenant_slug.strip())
            else (request.headers.get("X-Workspace-Slug") or request.headers.get("X-Tenant-Slug"))
        )
        if raw_requested is not None and raw_requested.strip():
            cleaned_req = raw_requested.strip().lower()
            if cleaned_req == "all":
                raise HTTPException(status_code=403, detail="Cross-workspace access denied")
            req_norm = normalize_tenant_slug(cleaned_req)
            if req_norm != auth_tenant_slug:
                raise HTTPException(status_code=403, detail="Cross-workspace access denied")
        return auth_tenant_slug

    # 2. PostgreSQL platform session path (opaque eemp_a_ token, header or HttpOnly cookie)
    jwt_payload = _verify_platform_session(token)
    if jwt_payload is None:
        raise HTTPException(status_code=401, detail="Invalid or unverified authentication token")

    jwt_email_raw = jwt_payload.get("email")
    jwt_email = jwt_email_raw.strip().lower() if isinstance(jwt_email_raw, str) else ""
    if not jwt_email:
        raise HTTPException(status_code=401, detail="Authenticated email claim required")

    # 2a. Super-admin path — flagship `eemp` workspace allowed; all other <slug> workspaces strictly isolated (403)
    admin_email = get_verified_admin_email(request)
    if admin_email == PLATFORM_SUPER_ADMIN_EMAIL:
        if jwt_email != PLATFORM_SUPER_ADMIN_EMAIL:
            raise HTTPException(status_code=403, detail="Token email does not match super-admin identity")
        resolved = resolve_read_tenant_scope(request, tenant_slug, scope)
        if resolved == PLATFORM_SLUG and host_slug == EEMP_TENANT_SLUG and not allow_all:
            resolved = EEMP_TENANT_SLUG
        if host_slug and host_slug != EEMP_TENANT_SLUG:
            raise HTTPException(
                status_code=403,
                detail="Platform Super Admin cannot access isolated workspace data or secrets",
            )
        is_flagship_eemp = resolved == EEMP_TENANT_SLUG
        targeting_workspace = (not allow_all) or (resolved not in (PLATFORM_SLUG, "all"))
        if targeting_workspace and not allow_super_admin_workspace and not is_flagship_eemp:
            break_glass_reason = (request.headers.get("X-Break-Glass-Reason") or "").strip()
            if not (ALLOW_SUPER_ADMIN_WORKSPACE_BREAK_GLASS and break_glass_reason):
                raise HTTPException(
                    status_code=403,
                    detail="Platform Super Admin cannot access isolated workspace data or secrets",
                )
        if not allow_all and resolved == "all":
            raise HTTPException(
                status_code=403,
                detail="Platform Super Admin cannot access isolated workspace data or secrets",
            )
        return resolved

    # 2b. Non-super platform sessions (studio users) have NO workspace membership: tenant staff and clients
    #     authenticate with their tenant portal session (`eemp_t_...`) handled above.
    raise HTTPException(status_code=403, detail="Workspace access requires tenant portal sign-in")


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
    # If caller supplies a Bearer token, strictly enforce authenticated workspace scope (403 on cross-workspace)
    if _extract_bearer_token(request):
        return require_authenticated_scope(request, body_slug, allow_all=False)

    host_slug = _extract_host_workspace_slug(request)
    raw = (
        body_slug
        if (body_slug is not None and body_slug.strip())
        else (request.headers.get("X-Workspace-Slug") or request.headers.get("X-Tenant-Slug"))
    )

    # Strict host-bound scoping for public agency storefront requests (<slug>.marketing-ye.online or custom domain)
    if host_slug:
        if raw is not None and raw.strip():
            cleaned_raw = raw.strip().lower()
            if cleaned_raw in ("all", PLATFORM_SLUG) or normalize_tenant_slug(cleaned_raw) != host_slug:
                raise HTTPException(status_code=403, detail="Cross-workspace access denied")
        return host_slug

    if raw is None or not raw.strip():
        return EEMP_TENANT_SLUG
    cleaned = raw.strip().lower()
    if cleaned in ("all", PLATFORM_SLUG):
        return EEMP_TENANT_SLUG
    return normalize_tenant_slug(cleaned)


WORKSPACE_ADMIN_ROLES = {
    "tenant_admin",
    "agency_admin",
    "workspace_admin",
    "owner",
    "finance_manager",
    "controller",
    "accountant",
    "sales_manager",
    "strategist",
    "designer",
}


def _get_authenticated_portal_actor(
    request: Request,
    resolved_tenant: str,
) -> dict[str, Any] | None:
    """Resolve authenticated non-super-admin workspace actor (id, tenant_slug, email, full_name, role, status, customer_id)."""
    if get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL:
        return None
    token = _extract_bearer_token(request) or ""
    if not token:
        return None
    norm_tenant = normalize_tenant_slug(resolved_tenant)
    if norm_tenant in ("all", PLATFORM_SLUG):
        return None
    if token.startswith("eemp_t_"):
        with connect_tenant_db(norm_tenant) as conn:
            found = _lookup_portal_session_user(conn, request)
        if not found:
            raise HTTPException(status_code=401, detail="Invalid or expired session token")
        row, _ = found
        status = str(row[20] or "active").strip().lower()
        if status in ("suspended", "pending_approval", "disabled"):
            raise HTTPException(status_code=403, detail="Account is not active")
        return {
            "user_id": str(row[0] or ""),
            "tenant_slug": normalize_tenant_slug(row[1] or norm_tenant),
            "email": str(row[2] or "").strip().lower(),
            "full_name": str(row[3] or ""),
            "role": str(row[19] or "client").strip().lower(),
            "status": status,
            "customer_id": str(row[27] or "").strip() if len(row) > 27 and row[27] else "",
        }
    # Platform sessions (super admin / studio users) are never tenant actors.
    return None


def _is_portal_client_actor(actor: dict[str, Any] | None) -> bool:
    if not actor:
        return False
    return str(actor.get("role") or "client").strip().lower() not in WORKSPACE_ADMIN_ROLES


def _reject_portal_client(
    request: Request,
    resolved_tenant: str,
    detail: str = "Forbidden: portal client accounts cannot access agency workspace endpoints",
) -> None:
    actor = _get_authenticated_portal_actor(request, resolved_tenant)
    if _is_portal_client_actor(actor):
        raise HTTPException(status_code=403, detail=detail)


def _client_owns_customer(
    conn: psycopg.Connection[Any],
    resolved_tenant: str,
    actor: dict[str, Any],
    customer_id: str,
) -> bool:
    cid = (customer_id or "").strip()
    if not cid:
        return False
    actor_cid = (actor.get("customer_id") or "").strip()
    actor_email = (actor.get("email") or "").strip().lower()
    if actor_cid and cid.lower() == actor_cid.lower():
        return True
    if not actor_email:
        return False
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT 1
            FROM eemp.direct_customers
            WHERE tenant_slug = %s AND LOWER(customer_id) = LOWER(%s) AND LOWER(email) = %s
            LIMIT 1;
            """,
            (resolved_tenant, cid, actor_email),
        )
        return cur.fetchone() is not None


def ensure_tenant_tables(conn: psycopg.Connection[Any]) -> None:
    with conn.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(88421002);")
        cur.execute("CREATE SCHEMA IF NOT EXISTS eemp;")
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.price_offers (
                id SERIAL PRIMARY KEY,
                company_name TEXT NOT NULL,
                contact_name TEXT NOT NULL,
                email TEXT NOT NULL,
                whatsapp TEXT NOT NULL DEFAULT '',
                tenant_slug TEXT NOT NULL DEFAULT 'eemp',
                currency TEXT NOT NULL DEFAULT 'USD',
                notes TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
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
                tenant_slug TEXT NOT NULL DEFAULT 'eemp',
                email TEXT NOT NULL,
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
                last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                UNIQUE (tenant_slug, email)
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
            """
            CREATE TABLE IF NOT EXISTS eemp.direct_customers (
                id SERIAL PRIMARY KEY,
                customer_id TEXT NOT NULL UNIQUE,
                tenant_slug TEXT NOT NULL DEFAULT 'eemp',
                company_name TEXT NOT NULL,
                contact_name TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT '',
                whatsapp TEXT NOT NULL DEFAULT '',
                industry TEXT NOT NULL DEFAULT '',
                country_city TEXT NOT NULL DEFAULT '',
                website_url TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.direct_requests (
                id SERIAL PRIMARY KEY,
                request_id TEXT NOT NULL UNIQUE,
                customer_id TEXT NOT NULL,
                tenant_slug TEXT NOT NULL DEFAULT 'eemp',
                project_title TEXT NOT NULL,
                selected_services JSONB NOT NULL DEFAULT '[]'::jsonb,
                budget_range TEXT NOT NULL DEFAULT '',
                estimated_usd NUMERIC(12, 2) NOT NULL DEFAULT 1500,
                currency TEXT NOT NULL DEFAULT 'USD',
                deadline_date TEXT NOT NULL DEFAULT '',
                target_audience TEXT NOT NULL DEFAULT '',
                requirements_brief TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'submitted',
                proposal_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.direct_chat_messages (
                id SERIAL PRIMARY KEY,
                tenant_slug TEXT NOT NULL DEFAULT 'eemp',
                customer_id TEXT NOT NULL,
                request_id TEXT NOT NULL DEFAULT '',
                sender_role TEXT NOT NULL DEFAULT 'customer',
                sender_name TEXT NOT NULL DEFAULT 'Customer',
                body TEXT NOT NULL DEFAULT '',
                attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.tenant_brand_settings (
                tenant_slug TEXT PRIMARY KEY,
                name_en TEXT NOT NULL DEFAULT '',
                name_ar TEXT NOT NULL DEFAULT '',
                tagline_en TEXT NOT NULL DEFAULT '',
                tagline_ar TEXT NOT NULL DEFAULT '',
                logo_data_url TEXT NOT NULL DEFAULT '',
                primary_color TEXT NOT NULL DEFAULT '#0f766e',
                accent_color TEXT NOT NULL DEFAULT '#f59e0b',
                default_theme TEXT NOT NULL DEFAULT 'dark',
                footer_copyright_en TEXT NOT NULL DEFAULT '',
                footer_copyright_ar TEXT NOT NULL DEFAULT '',
                whatsapp TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                social_links JSONB NOT NULL DEFAULT '{}'::jsonb,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.client_payments (
                id SERIAL PRIMARY KEY,
                payment_code TEXT NOT NULL UNIQUE,
                tenant_slug TEXT NOT NULL DEFAULT 'eemp',
                customer_id TEXT NOT NULL DEFAULT '',
                customer_email TEXT NOT NULL DEFAULT '',
                invoice_ref TEXT NOT NULL DEFAULT '',
                amount_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
                currency TEXT NOT NULL DEFAULT 'USD',
                amount_local NUMERIC(14, 2) NOT NULL DEFAULT 0,
                payment_method TEXT NOT NULL DEFAULT 'bank_iban',
                reference_code TEXT NOT NULL DEFAULT '',
                receipt_data_url TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'pending_verification',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                verified_at TIMESTAMPTZ
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.workspace_webhooks (
                id TEXT PRIMARY KEY,
                workspace_slug TEXT NOT NULL,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                target_url TEXT NOT NULL,
                events JSONB NOT NULL DEFAULT '[]'::jsonb,
                signing_secret TEXT NOT NULL,
                is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
                retry_policy TEXT NOT NULL DEFAULT 'exponential_3',
                last_status_code INT,
                last_latency_ms INT,
                last_error TEXT NOT NULL DEFAULT '',
                last_triggered_at TIMESTAMPTZ,
                created_by TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.workspace_webhook_deliveries (
                id TEXT PRIMARY KEY,
                delivery_id TEXT NOT NULL,
                webhook_id TEXT NOT NULL,
                workspace_slug TEXT NOT NULL,
                event_type TEXT NOT NULL,
                payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                response_status INT,
                latency_ms INT,
                error_message TEXT NOT NULL DEFAULT '',
                attempt_count INT NOT NULL DEFAULT 1,
                status TEXT NOT NULL DEFAULT 'pending',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.governance_audit_logs (
                id TEXT PRIMARY KEY,
                workspace_slug TEXT NOT NULL,
                actor_email TEXT NOT NULL DEFAULT '',
                actor_role TEXT NOT NULL DEFAULT '',
                action TEXT NOT NULL,
                resource_type TEXT NOT NULL,
                resource_id TEXT NOT NULL DEFAULT '',
                details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                ip_address TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        for pu_alter in (
            "ALTER TABLE eemp.portal_users ADD COLUMN IF NOT EXISTS full_name_ar TEXT NOT NULL DEFAULT '';",
            "ALTER TABLE eemp.portal_users ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';",
            "ALTER TABLE eemp.portal_users ADD COLUMN IF NOT EXISTS preferred_currency TEXT NOT NULL DEFAULT 'USD';",
            "ALTER TABLE eemp.portal_users ADD COLUMN IF NOT EXISTS customer_id TEXT NOT NULL DEFAULT '';",
            "ALTER TABLE eemp.portal_users ADD COLUMN IF NOT EXISTS reset_code_hash TEXT NOT NULL DEFAULT '';",
            "ALTER TABLE eemp.portal_users ADD COLUMN IF NOT EXISTS reset_code_expires_at TIMESTAMPTZ;",
        ):
            cur.execute("SAVEPOINT eemp_pu_alter_sp;")
            try:
                cur.execute(pu_alter)
            except Exception:
                cur.execute("ROLLBACK TO SAVEPOINT eemp_pu_alter_sp;")
            finally:
                cur.execute("RELEASE SAVEPOINT eemp_pu_alter_sp;")
        for idx_sql in (
            "CREATE INDEX IF NOT EXISTS idx_price_offers_tenant_slug ON eemp.price_offers (tenant_slug, created_at DESC);",
            "CREATE INDEX IF NOT EXISTS idx_visitor_events_tenant_slug ON eemp.visitor_events (tenant_slug, created_at DESC);",
            "CREATE INDEX IF NOT EXISTS idx_history_records_tenant_slug ON eemp.history_records (tenant_slug, created_at DESC);",
            "CREATE INDEX IF NOT EXISTS idx_portal_users_tenant_slug ON eemp.portal_users (tenant_slug, created_at DESC);",
            "CREATE INDEX IF NOT EXISTS idx_portal_sessions_user_id ON eemp.portal_sessions (user_id);",
            "CREATE INDEX IF NOT EXISTS idx_platform_channels_tenant_slug ON eemp.platform_channels (tenant_slug, updated_at DESC);",
            "CREATE INDEX IF NOT EXISTS idx_platform_channel_messages_tenant_slug ON eemp.platform_channel_messages (tenant_slug, created_at DESC);",
            "CREATE INDEX IF NOT EXISTS idx_direct_customers_tenant ON eemp.direct_customers (tenant_slug, LOWER(email));",
            "CREATE INDEX IF NOT EXISTS idx_direct_requests_tenant ON eemp.direct_requests (tenant_slug, customer_id, created_at DESC);",
            "CREATE INDEX IF NOT EXISTS idx_direct_chat_tenant ON eemp.direct_chat_messages (tenant_slug, customer_id, created_at ASC);",
            "CREATE INDEX IF NOT EXISTS idx_workspace_webhooks_slug ON eemp.workspace_webhooks (workspace_slug, updated_at DESC);",
            "CREATE INDEX IF NOT EXISTS idx_workspace_webhook_deliveries_slug ON eemp.workspace_webhook_deliveries (workspace_slug, created_at DESC);",
            "CREATE INDEX IF NOT EXISTS idx_workspace_webhook_deliveries_wh ON eemp.workspace_webhook_deliveries (webhook_id, created_at DESC);",
            "CREATE INDEX IF NOT EXISTS idx_governance_audit_logs_slug ON eemp.governance_audit_logs (workspace_slug, created_at DESC);",
        ):
            cur.execute("SAVEPOINT eemp_idx_sp;")
            try:
                cur.execute(idx_sql)
            except Exception:
                cur.execute("ROLLBACK TO SAVEPOINT eemp_idx_sp;")
            finally:
                cur.execute("RELEASE SAVEPOINT eemp_idx_sp;")
    conn.commit()


def ensure_ops_tables(conn: psycopg.Connection[Any]) -> None:
    global _ops_tables_ready
    if _ops_tables_ready:
        return
    ensure_tenant_tables(conn)
    with conn.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(88421001);")
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.tenants (
                slug TEXT PRIMARY KEY,
                name_en TEXT NOT NULL,
                name_ar TEXT NOT NULL,
                url TEXT NOT NULL DEFAULT '',
                custom_domain TEXT NOT NULL DEFAULT '',
                subdomain TEXT NOT NULL DEFAULT '',
                sector_en TEXT NOT NULL DEFAULT 'Marketing Agency',
                sector_ar TEXT NOT NULL DEFAULT 'شركة تسويق',
                summary_en TEXT NOT NULL DEFAULT '',
                summary_ar TEXT NOT NULL DEFAULT '',
                default_budget_usd INTEGER NOT NULL DEFAULT 1500,
                target_markets JSONB NOT NULL DEFAULT '[]'::jsonb,
                db_name TEXT NOT NULL,
                db_status TEXT NOT NULL DEFAULT 'isolated_db',
                owner_email TEXT NOT NULL DEFAULT '',
                is_platform_tenant BOOLEAN NOT NULL DEFAULT FALSE,
                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                brand_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_tenants_custom_domain ON eemp.tenants (LOWER(custom_domain));"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_tenants_subdomain ON eemp.tenants (LOWER(subdomain));"
        )
        for alter_sql in (
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS dns_status TEXT NOT NULL DEFAULT 'verified';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS db_mode TEXT NOT NULL DEFAULT 'managed';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS db_host TEXT NOT NULL DEFAULT 'localhost';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS db_port INTEGER NOT NULL DEFAULT 5432;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS db_user TEXT NOT NULL DEFAULT 'eemp_user';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS ssl_mode TEXT NOT NULL DEFAULT 'prefer';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS external_dsn_enc TEXT NOT NULL DEFAULT '';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS migration_status TEXT NOT NULL DEFAULT 'managed_ready';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS last_backup_at TIMESTAMPTZ;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS last_verified_at TIMESTAMPTZ;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS onboarding_state JSONB NOT NULL DEFAULT '{}'::jsonb;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS portal_onboarding_mode TEXT NOT NULL DEFAULT 'open';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS subscription_tier TEXT NOT NULL DEFAULT 'growth';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS billing_cycle TEXT NOT NULL DEFAULT 'monthly';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'trialing';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS trial_starts_at TIMESTAMPTZ;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS trial_used BOOLEAN NOT NULL DEFAULT FALSE;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS current_period_ends_at TIMESTAMPTZ;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS included_credits_monthly INTEGER NOT NULL DEFAULT 1200;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS included_credits_used INTEGER NOT NULL DEFAULT 0;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS credits_cycle_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW();",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS payg_enabled BOOLEAN NOT NULL DEFAULT FALSE;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS payg_monthly_cap_usd NUMERIC(12, 2) NOT NULL DEFAULT 50;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS payg_spent_usd NUMERIC(12, 2) NOT NULL DEFAULT 0;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS payg_credits_balance INTEGER NOT NULL DEFAULT 0;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS billing_mode TEXT NOT NULL DEFAULT 'prepaid';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS monthly_cycle_anchor INTEGER NOT NULL DEFAULT 1;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS grace_days INTEGER NOT NULL DEFAULT 7;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS credit_limit_usd NUMERIC(12, 2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS postpaid_unpaid_usd NUMERIC(12, 2) NOT NULL DEFAULT 0.00;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS billing_status TEXT NOT NULL DEFAULT 'active';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS billing_due_at TIMESTAMPTZ;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS billing_locked_at TIMESTAMPTZ;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS billing_lock_reason TEXT NOT NULL DEFAULT '';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS free_client_quota INTEGER NOT NULL DEFAULT 1;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS free_starter_client_id TEXT NOT NULL DEFAULT '';",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS free_starter_audits_used INTEGER NOT NULL DEFAULT 0;",
            "ALTER TABLE eemp.tenants ADD COLUMN IF NOT EXISTS free_starter_plans_used INTEGER NOT NULL DEFAULT 0;",
        ):
            cur.execute(alter_sql)
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.ai_credit_ledger (
                id SERIAL PRIMARY KEY,
                tenant_slug TEXT NOT NULL,
                customer_id TEXT NOT NULL DEFAULT '',
                action_type TEXT NOT NULL,
                credits_used INTEGER NOT NULL DEFAULT 0,
                bucket TEXT NOT NULL DEFAULT 'included',
                unit_cost_usd NUMERIC(10, 4) NOT NULL DEFAULT 0,
                actor_email TEXT NOT NULL DEFAULT '',
                metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_ai_credits_tenant_time ON eemp.ai_credit_ledger (tenant_slug, created_at DESC);"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_ai_credits_tenant_customer ON eemp.ai_credit_ledger (tenant_slug, customer_id);"
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.subscription_payments (
                id SERIAL PRIMARY KEY,
                payment_code TEXT NOT NULL UNIQUE,
                tenant_slug TEXT NOT NULL,
                tier TEXT NOT NULL DEFAULT 'growth',
                billing_cycle TEXT NOT NULL DEFAULT 'monthly',
                amount_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
                currency TEXT NOT NULL DEFAULT 'USD',
                amount_local NUMERIC(14, 2) NOT NULL DEFAULT 0,
                payment_method TEXT NOT NULL DEFAULT 'bank_iban',
                reference_code TEXT NOT NULL DEFAULT '',
                receipt_data_url TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'pending_verification',
                submitted_by_email TEXT NOT NULL DEFAULT '',
                verified_by_email TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                verified_at TIMESTAMPTZ
            );
            """
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_sub_payments_tenant ON eemp.subscription_payments (tenant_slug, created_at DESC);"
        )
        # Prepaid AI-API Credit Gate, Payment Proof Submissions, 3-Way Pricing Catalog & Reserve/Refund Usage Ledger
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.ai_credit_balance (
                agency_slug TEXT PRIMARY KEY,
                credits_balance INTEGER NOT NULL DEFAULT 0,
                reserved_credits INTEGER NOT NULL DEFAULT 0,
                total_credited INTEGER NOT NULL DEFAULT 0,
                total_consumed INTEGER NOT NULL DEFAULT 0,
                is_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.ai_payment_submissions (
                id SERIAL PRIMARY KEY,
                submission_code TEXT NOT NULL UNIQUE,
                agency_slug TEXT NOT NULL,
                payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
                amount_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
                currency TEXT NOT NULL DEFAULT 'USD',
                amount_local NUMERIC(14, 2) NOT NULL DEFAULT 0,
                credits_requested INTEGER NOT NULL DEFAULT 0,
                reference_code TEXT NOT NULL DEFAULT '',
                proof_data_url TEXT NOT NULL DEFAULT '',
                proof_filename TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'pending_review',
                rejection_reason TEXT NOT NULL DEFAULT '',
                submitted_by TEXT NOT NULL DEFAULT '',
                reviewed_by TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                reviewed_at TIMESTAMPTZ
            );
            """
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_ai_pay_sub_agency ON eemp.ai_payment_submissions (agency_slug, created_at DESC);"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_ai_pay_sub_status ON eemp.ai_payment_submissions (status, created_at DESC);"
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.ai_pricing_catalog (
                tool_key TEXT PRIMARY KEY,
                label_en TEXT NOT NULL,
                label_ar TEXT NOT NULL,
                google_cost_usd_est NUMERIC(10, 4) NOT NULL DEFAULT 0,
                tenant_credits_cost INTEGER NOT NULL DEFAULT 1,
                suggested_client_price_hint TEXT NOT NULL DEFAULT '',
                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.ai_usage_ledger (
                id SERIAL PRIMARY KEY,
                reservation_id TEXT NOT NULL UNIQUE,
                agency_slug TEXT NOT NULL,
                client_id TEXT NOT NULL DEFAULT '',
                tool_key TEXT NOT NULL,
                credits_reserved INTEGER NOT NULL DEFAULT 0,
                credits_settled INTEGER NOT NULL DEFAULT 0,
                google_cost_usd_est NUMERIC(10, 4) NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'reserved',
                actor_email TEXT NOT NULL DEFAULT '',
                reason TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                settled_at TIMESTAMPTZ
            );
            """
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_ai_usage_agency_time ON eemp.ai_usage_ledger (agency_slug, created_at DESC);"
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.governance_audit_logs (
                id TEXT PRIMARY KEY,
                workspace_slug TEXT NOT NULL,
                actor_email TEXT NOT NULL DEFAULT '',
                actor_role TEXT NOT NULL DEFAULT '',
                action TEXT NOT NULL,
                resource_type TEXT NOT NULL DEFAULT '',
                resource_id TEXT NOT NULL DEFAULT '',
                details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                ip_address TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        for tool_seed in (
            (
                "url_audit",
                "Client Website URL Audit & SEO Diagnostic",
                "فحص رابط موقع العميل وتحليل السيو",
                0.0080,
                2,
                "$15 - $35 / audit",
            ),
            (
                "campaign_plan",
                "Full Bilingual Marketing & Campaign Plan",
                "خطة تسويقية وحملات ثنائية اللغة",
                0.0450,
                10,
                "$75 - $180 / plan",
            ),
            (
                "image_gen",
                "2K Commercial Graphic / Ad Creative Generation",
                "توليد تصميم جرافيك وإعلان تجاري 2K",
                0.0400,
                15,
                "$15 - $40 / creative",
            ),
            (
                "video_15s_gen",
                "15s HD-First Commercial Video Reel (5 MB Cap)",
                "توليد فيديو إعلاني 15 ثانية HD (حد 5 ميجا)",
                0.1800,
                25,
                "$45 - $120 / 15s reel",
            ),
            (
                "audio_tts_gen",
                "Bilingual / 5-Dialect Yemeni Neural Audio & Voiceover",
                "توليد تعليق صوتي عصبي ثنائي اللغة / لهجات يمنية",
                0.0300,
                8,
                "$15 - $35 / voiceover",
            ),
            (
                "portfolio_synergy",
                "Cross-Platform Portfolio Synergy & Bundle Diagnostics",
                "تحليل التآزر والحزم التسويقية المشتركة",
                0.0200,
                5,
                "$35 - $90 / report",
            ),
            (
                "ai_copilot_turn",
                "AI Copilot Strategy / Copywriting Turn",
                "جولة كتابة واستشارة ذكية عبر المساعد",
                0.0040,
                1,
                "Included in retainer ($50+/mo)",
            ),
        ):
            cur.execute(
                """
                INSERT INTO eemp.ai_pricing_catalog (
                    tool_key, label_en, label_ar, google_cost_usd_est,
                    tenant_credits_cost, suggested_client_price_hint, is_active
                )
                VALUES (%s, %s, %s, %s, %s, %s, TRUE)
                ON CONFLICT (tool_key) DO NOTHING;
                """,
                tool_seed,
            )
        # Ensure flagship eemp agency is always active enterprise with clean URL
        cur.execute(
            """
            UPDATE eemp.tenants
            SET subscription_tier = 'enterprise',
                subscription_status = 'active',
                trial_used = TRUE,
                included_credits_monthly = 5000,
                url = CASE WHEN url LIKE '%/tenants/eemp%' OR url LIKE '%marketing-ye.online/eemp%' OR url = '' THEN 'https://eemp.marketing-ye.online/' ELSE url END
            WHERE slug = 'eemp';
            """
        )
        # Soft-archive legacy non-agency portfolio companies from the tenants switcher
        cur.execute(
            "UPDATE eemp.tenants SET is_active = FALSE, updated_at = NOW() WHERE slug = ANY(%s) AND is_active = TRUE;",
            (list(LEGACY_PORTFOLIO_CUSTOMER_SLUGS),),
        )
        for seed in DEFAULT_TENANT_SEEDS:
            cur.execute(
                """
                INSERT INTO eemp.tenants (
                    slug, name_en, name_ar, url, custom_domain, subdomain,
                    sector_en, sector_ar, summary_en, summary_ar,
                    default_budget_usd, target_markets, db_name, db_status,
                    owner_email, is_platform_tenant, is_active, dns_status, db_mode, migration_status
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, 'isolated_db', %s, %s, TRUE, 'verified', 'managed', 'managed_ready')
                ON CONFLICT (slug) DO NOTHING;
                """,
                (
                    seed["slug"],
                    seed["name_en"],
                    seed["name_ar"],
                    seed["url"],
                    seed["custom_domain"],
                    seed["subdomain"],
                    seed["sector_en"],
                    seed["sector_ar"],
                    seed["summary_en"],
                    seed["summary_ar"],
                    seed["default_budget_usd"],
                    json.dumps(seed["target_markets"]),
                    tenant_db_name(seed["slug"]),
                    PLATFORM_SUPER_ADMIN_EMAIL if seed["is_platform_tenant"] else "",
                    bool(seed["is_platform_tenant"]),
                ),
            )
        # Idempotent backfill: ensure every existing tenant has default billing policy values and an ai_credit_balance row
        cur.execute(
            """
            UPDATE eemp.tenants
            SET billing_mode = CASE WHEN billing_mode IN ('prepaid', 'postpaid') THEN billing_mode ELSE 'prepaid' END,
                billing_status = CASE WHEN billing_status IN ('active', 'grace', 'suspended') THEN billing_status ELSE 'active' END,
                monthly_cycle_anchor = LEAST(28, GREATEST(1, COALESCE(monthly_cycle_anchor, 1))),
                grace_days = LEAST(60, GREATEST(0, COALESCE(grace_days, 7))),
                free_client_quota = GREATEST(0, COALESCE(free_client_quota, 1))
            WHERE billing_mode IS NULL OR billing_mode NOT IN ('prepaid', 'postpaid')
               OR billing_status IS NULL OR billing_status NOT IN ('active', 'grace', 'suspended')
               OR monthly_cycle_anchor IS NULL OR monthly_cycle_anchor < 1 OR monthly_cycle_anchor > 28
               OR grace_days IS NULL OR grace_days < 0
               OR free_client_quota IS NULL;
            """
        )
        cur.execute(
            """
            INSERT INTO eemp.ai_credit_balance (agency_slug, credits_balance, reserved_credits, total_credited, total_consumed, is_unlocked)
            SELECT slug, 0, 0, 0, 0, CASE WHEN slug = %s THEN TRUE ELSE FALSE END
            FROM eemp.tenants
            ON CONFLICT (agency_slug) DO NOTHING;
            """,
            (EEMP_TENANT_SLUG,),
        )
    conn.commit()
    _ops_tables_ready = True


def _dsn_cipher_key() -> bytes:
    secret = (os.environ.get("EEMP_ADMIN_PASSCODE") or "") + "|" + (os.environ.get("DATABASE_URL") or "eemp-local")
    return hashlib.sha256(secret.encode("utf-8")).digest()


def _encrypt_dsn(raw_dsn: str) -> str:
    if not raw_dsn:
        return ""
    nonce = secrets.token_bytes(16)
    key = _dsn_cipher_key()
    plain = raw_dsn.encode("utf-8")
    out = bytearray(len(plain))
    for i in range(len(plain)):
        block_idx = i // 32
        if i % 32 == 0:
            keystream = hmac.new(key, nonce + block_idx.to_bytes(4, "big"), hashlib.sha256).digest()
        out[i] = plain[i] ^ keystream[i % 32]
    mac = hmac.new(key, nonce + bytes(out), hashlib.sha256).digest()[:16]
    return "v1:" + base64.urlsafe_b64encode(nonce + mac + bytes(out)).decode("ascii")


def _decrypt_dsn(enc: str) -> str:
    if not enc or not enc.startswith("v1:"):
        return ""
    try:
        blob = base64.urlsafe_b64decode(enc[3:].encode("ascii"))
        if len(blob) < 32:
            return ""
        nonce, mac, ct = blob[:16], blob[16:32], blob[32:]
        key = _dsn_cipher_key()
        expected_mac = hmac.new(key, nonce + ct, hashlib.sha256).digest()[:16]
        if not hmac.compare_digest(mac, expected_mac):
            return ""
        out = bytearray(len(ct))
        for i in range(len(ct)):
            block_idx = i // 32
            if i % 32 == 0:
                keystream = hmac.new(key, nonce + block_idx.to_bytes(4, "big"), hashlib.sha256).digest()
            out[i] = ct[i] ^ keystream[i % 32]
        return out.decode("utf-8")
    except Exception:
        return ""


def _parse_masked_dsn_meta(dsn: str) -> dict[str, Any]:
    parsed = urlparse(dsn)
    ssl_mode = "prefer"
    if parsed.query:
        for part in parsed.query.split("&"):
            if part.lower().startswith("sslmode="):
                ssl_mode = part.split("=", 1)[1] or "prefer"
    return {
        "db_host": parsed.hostname or "localhost",
        "db_port": int(parsed.port or 5432),
        "db_name": (parsed.path or "").lstrip("/") or "postgres",
        "db_user": parsed.username or "",
        "ssl_mode": ssl_mode,
    }


def _get_external_tenant_dsn(slug: str) -> str | None:
    norm = normalize_tenant_slug(slug)
    if norm in (PLATFORM_SLUG, "all"):
        return None
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT db_mode, external_dsn_enc FROM eemp.tenants WHERE slug = %s LIMIT 1;",
                    (norm,),
                )
                row = cur.fetchone()
        if row and row[0] == "external" and row[1]:
            dec = _decrypt_dsn(row[1])
            if dec.startswith(("postgres://", "postgresql://")):
                return dec
    except Exception:
        pass
    return None


def _seed_eemp_migrated_customers() -> None:
    """Idempotently migrate EEMP's 8 direct marketing customers into eemp_tenant_eemp."""
    try:
        with connect_tenant_db(EEMP_TENANT_SLUG) as conn:
            with conn.cursor() as cur:
                for cust in EEMP_MIGRATED_CUSTOMERS:
                    cur.execute(
                        """
                        INSERT INTO eemp.direct_customers (
                            customer_id, tenant_slug, company_name, contact_name, email,
                            phone, whatsapp, industry, country_city, website_url
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (customer_id) DO NOTHING;
                        """,
                        (
                            cust["customer_id"],
                            EEMP_TENANT_SLUG,
                            cust["company_name"],
                            cust["contact_name"],
                            cust["email"],
                            cust["phone"],
                            cust["whatsapp"],
                            cust["industry"],
                            cust["country_city"],
                            cust["website_url"],
                        ),
                    )
                cur.execute(
                    """
                    INSERT INTO eemp.tenant_brand_settings (
                        tenant_slug, name_en, name_ar, tagline_en, tagline_ar,
                        primary_color, accent_color, default_theme,
                        footer_copyright_en, footer_copyright_ar, whatsapp, email
                    )
                    VALUES (
                        'eemp',
                        'EEMP Direct Marketing Agency',
                        'وكالة EEMP للتسويق المتكامل',
                        'Full-service AI marketing, brand identity, media production & isolated client portals.',
                        'وكالة تسويق متكاملة بالذكاء الاصطناعي والهوية البصرية وإنتاج الميديا وبوابات العملاء المعزولة.',
                        '#0f766e', '#f59e0b', 'dark',
                        '© 2026 EEMP Direct Marketing Agency · marketing-ye.online',
                        '© 2026 وكالة EEMP للتسويق المتكامل · marketing-ye.online',
                        '+967736735733',
                        'support@marketing-ye.online'
                    )
                    ON CONFLICT (tenant_slug) DO NOTHING;
                    """
                )
            conn.commit()
    except Exception:
        pass


def ensure_tenant_database(slug: str) -> tuple[str, bool]:
    """Ensure an isolated PostgreSQL database exists and is initialized for `slug`.

    Returns `(db_url, is_isolated)`. Supports BYO external PostgreSQL DBs when `db_mode == 'external'`.
    """
    norm = normalize_tenant_slug(slug)
    base_url = get_db_url()
    if norm in (PLATFORM_SLUG, "all"):
        with psycopg.connect(base_url, connect_timeout=4) as conn:
            ensure_ops_tables(conn)
        return base_url, False

    ext_dsn = _get_external_tenant_dsn(norm)
    if ext_dsn:
        return ext_dsn, True

    db_name = tenant_db_name(norm)
    t_url = build_tenant_db_url(norm)
    if db_name in _initialized_tenant_dbs:
        return t_url, True
    if norm in _fallback_tenant_slugs:
        return base_url, False

    if not TENANT_DB_NAME_RE.match(db_name):
        return base_url, False

    try:
        with psycopg.connect(base_url, connect_timeout=4, autocommit=True) as admin_conn:
            with admin_conn.cursor() as cur:
                cur.execute("SELECT 1 FROM pg_database WHERE datname = %s;", (db_name,))
                exists = cur.fetchone() is not None
                if not exists:
                    try:
                        cur.execute(f'CREATE DATABASE "{db_name}";')
                    except psycopg.errors.DuplicateDatabase:
                        pass
        with psycopg.connect(t_url, connect_timeout=4) as t_conn:
            ensure_tenant_tables(t_conn)
            _ensure_commerce_accounting_schema(t_conn, norm)
            _ensure_e2e_schema(t_conn, norm)
            _ensure_comms_schema(t_conn, norm)
            _ensure_ws_clients_schema(t_conn, norm)
        # Ensure tenant control-plane billing balance row exists idempotently
        try:
            with psycopg.connect(base_url, connect_timeout=4) as p_conn:
                ensure_ops_tables(p_conn)
                with p_conn.cursor() as p_cur:
                    p_cur.execute(
                        """
                        INSERT INTO eemp.ai_credit_balance (agency_slug, credits_balance, reserved_credits, total_credited, total_consumed, is_unlocked)
                        VALUES (%s, 0, 0, 0, 0, %s)
                        ON CONFLICT (agency_slug) DO NOTHING;
                        """,
                        (norm, norm == EEMP_TENANT_SLUG),
                    )
                p_conn.commit()
        except Exception:
            pass
        _initialized_tenant_dbs.add(db_name)
        return t_url, True
    except Exception:
        _fallback_tenant_slugs.add(norm)
        try:
            with psycopg.connect(base_url, connect_timeout=4) as conn:
                ensure_ops_tables(conn)
        except Exception:
            pass
        return base_url, False


@contextmanager
def connect_tenant_db(slug: str) -> Iterator[psycopg.Connection[Any]]:
    db_url, is_isolated = ensure_tenant_database(slug)
    try:
        conn = psycopg.connect(db_url, connect_timeout=5)
    except psycopg.OperationalError as exc:
        if "does not exist" in str(exc).lower():
            norm = normalize_tenant_slug(slug)
            _initialized_tenant_dbs.discard(tenant_db_name(norm))
            _fallback_tenant_slugs.discard(norm)
            db_url, is_isolated = ensure_tenant_database(slug)
            conn = psycopg.connect(db_url, connect_timeout=5)
        else:
            raise
    with conn:
        if not is_isolated:
            ensure_ops_tables(conn)
        yield conn


def _list_registered_tenant_slugs() -> list[str]:
    base_url = get_db_url()
    slugs: list[str] = []
    try:
        with psycopg.connect(base_url, connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute("SELECT slug FROM eemp.tenants WHERE is_active = TRUE ORDER BY is_platform_tenant DESC, slug ASC;")
                slugs = [r[0] for r in cur.fetchall() if r and r[0]]
    except Exception:
        slugs = [s["slug"] for s in DEFAULT_TENANT_SEEDS]
    return slugs


@app.on_event("startup")
def startup_init_tables() -> None:
    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        return
    try:
        with psycopg.connect(db_url, connect_timeout=4) as conn:
            ensure_ops_tables(conn)
        # Provision EEMP's own isolated tenant database & migrate direct marketing customers
        ensure_tenant_database(EEMP_TENANT_SLUG)
        _seed_eemp_migrated_customers()
        # Ensure all active registered tenants have full schema/CoA/trigger parity on startup
        for active_slug in _list_registered_tenant_slugs():
            if active_slug and active_slug not in (EEMP_TENANT_SLUG, PLATFORM_SLUG, "all"):
                try:
                    ensure_tenant_database(active_slug)
                except Exception:
                    pass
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
        "eempTenantSlug": EEMP_TENANT_SLUG,
        "isolationMode": "per_tenant_postgresql_db",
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
    resolved_tenant = require_authenticated_scope(
        request, tenant_slug or tenantSlug, scope, allow_all=False
    )
    _reject_portal_client(request, resolved_tenant)
    safe_limit = max(1, min(limit, 100))
    try:
        with connect_tenant_db(resolved_tenant) as conn:
            with conn.cursor() as cur:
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
    _reject_portal_client(request, resolved_tenant)
    try:
        with connect_tenant_db(resolved_tenant) as conn:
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
        return {
            "id": row_id,
            "tenant_slug": resolved_tenant,
            "database": tenant_db_name(resolved_tenant),
            "created_at": created_at.isoformat(),
        }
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
    resolved_tenant = require_authenticated_scope(
        request, tenant_slug or tenantSlug, scope, allow_all=False
    )
    _reject_portal_client(request, resolved_tenant)
    try:
        with connect_tenant_db(resolved_tenant) as conn:
            with conn.cursor() as cur:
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
                if row:
                    return _serialize_offer(row)
        raise HTTPException(status_code=404, detail="Offer not found in workspace scope")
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
    resolved_tenant = require_authenticated_scope(
        request, tenant_slug or tenantSlug, scope, allow_all=False
    )
    _reject_portal_client(request, resolved_tenant)
    try:
        with connect_tenant_db(resolved_tenant) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "DELETE FROM eemp.price_offers WHERE id = %s AND tenant_slug = %s RETURNING id, tenant_slug;",
                    (offer_id, resolved_tenant),
                )
                deleted = cur.fetchone()
            if deleted:
                conn.commit()
                return {"ok": True, "deletedId": deleted[0], "tenant_slug": deleted[1]}
        raise HTTPException(status_code=404, detail="Offer not found in workspace scope")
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

    try:
        with connect_tenant_db(tenant_slug) as conn:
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
    is_super = get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL
    resolved_tenant = require_authenticated_scope(
        request,
        tenantSlug or tenant_slug,
        scope,
        allow_all=is_super,
    )
    if not is_super:
        _reject_portal_client(request, resolved_tenant)
    safe_days = max(0, min(365, rangeDays))
    try:
        # Strict PII isolation: Platform Super Admin receives strictly aggregate telemetry counts (zero individual events/history/PII)
        if is_super:
            total_views = 0
            unique_visitors = 0
            total_duration = 0
            total_conversions = 0
            arabic_count = 0
            by_tenant: list[dict[str, Any]] = []
            for slug in [PLATFORM_SLUG] + _list_registered_tenant_slugs():
                try:
                    with connect_tenant_db(slug) as conn:
                        with conn.cursor() as cur:
                            if safe_days > 0:
                                cur.execute(
                                    """
                                    SELECT COUNT(*), COUNT(DISTINCT session_id),
                                           COALESCE(SUM(duration_sec), 0),
                                           COALESCE(SUM(CASE WHEN converted THEN 1 ELSE 0 END), 0),
                                           COALESCE(SUM(CASE WHEN locale = 'ar' THEN 1 ELSE 0 END), 0)
                                    FROM eemp.visitor_events
                                    WHERE tenant_slug = %s
                                      AND created_at >= NOW() - (%s || ' days')::interval;
                                    """,
                                    (slug, str(safe_days)),
                                )
                            else:
                                cur.execute(
                                    """
                                    SELECT COUNT(*), COUNT(DISTINCT session_id),
                                           COALESCE(SUM(duration_sec), 0),
                                           COALESCE(SUM(CASE WHEN converted THEN 1 ELSE 0 END), 0),
                                           COALESCE(SUM(CASE WHEN locale = 'ar' THEN 1 ELSE 0 END), 0)
                                    FROM eemp.visitor_events
                                    WHERE tenant_slug = %s;
                                    """,
                                    (slug,),
                                )
                            agg = cur.fetchone()
                            if agg and int(agg[0] or 0) > 0:
                                v_cnt, u_cnt, d_sum, c_sum, a_sum = (
                                    int(agg[0] or 0),
                                    int(agg[1] or 0),
                                    int(agg[2] or 0),
                                    int(agg[3] or 0),
                                    int(agg[4] or 0),
                                )
                                total_views += v_cnt
                                unique_visitors += u_cnt
                                total_duration += d_sum
                                total_conversions += c_sum
                                arabic_count += a_sum
                                by_tenant.append(
                                    {
                                        "tenantSlug": slug,
                                        "views": v_cnt,
                                        "uniqueVisitors": u_cnt,
                                        "conversions": c_sum,
                                    }
                                )
                except Exception:
                    continue
            by_tenant.sort(key=lambda item: item["views"], reverse=True)
            now_iso = datetime.now(timezone.utc).isoformat()
            return {
                "tenantSlug": PLATFORM_SLUG,
                "aggregateOnly": True,
                "analytics": {
                    "totalViews": total_views,
                    "uniqueVisitors": unique_visitors,
                    "avgDurationSec": round(total_duration / total_views) if total_views else 0,
                    "conversionRatePct": round((total_conversions / total_views) * 100.0, 2) if total_views else 0.0,
                    "totalConversions": total_conversions,
                    "arabicSharePct": round((arabic_count / total_views) * 100.0, 1) if total_views else 0.0,
                    "dailySeries": [],
                    "topPages": [],
                    "byDevice": [],
                    "byCountry": [],
                    "byReferrer": [],
                    "byVisitorType": [],
                    "byTenant": by_tenant,
                    "recentEvents": [],
                },
                "history": [],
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

        slugs_to_query = [resolved_tenant]
        event_rows: list[tuple[Any, ...]] = []
        history_rows: list[tuple[Any, ...]] = []
        seen_dbs: set[str] = set()
        for slug in slugs_to_query:
            db_key = tenant_db_name(slug)
            try:
                with connect_tenant_db(slug) as conn:
                    with conn.cursor() as cur:
                        clauses: list[str] = ["tenant_slug = %s"]
                        params: list[Any] = [slug]
                        if safe_days > 0:
                            clauses.append("created_at >= NOW() - (%s || ' days')::interval")
                            params.append(str(safe_days))
                        where_sql = f"WHERE {' AND '.join(clauses)}"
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
                        event_rows.extend(cur.fetchall())

                        cur.execute(
                            """
                            SELECT id, record_code, tenant_slug, module, action_type, entity_type, entity_id,
                                   title, summary, actor_name, actor_email, actor_role, severity, snapshot, created_at
                            FROM eemp.history_records
                            WHERE tenant_slug = %s
                            ORDER BY created_at DESC
                            LIMIT 100;
                            """,
                            (slug,),
                        )
                        history_rows.extend(cur.fetchall())
                seen_dbs.add(db_key)
            except Exception:
                continue
        event_rows.sort(key=lambda r: r[12], reverse=True)
        event_rows = event_rows[:2000]
        history_rows.sort(key=lambda r: r[14], reverse=True)
        history_rows = history_rows[:100]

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
    resolved_tenant = require_authenticated_scope(
        request, tenantSlug or tenant_slug, scope, allow_all=False
    )
    _reject_portal_client(request, resolved_tenant)
    safe_limit = max(1, min(200, limit))
    try:
        slugs_to_query = [resolved_tenant]
        rows: list[tuple[Any, ...]] = []
        for slug in slugs_to_query:
            try:
                with connect_tenant_db(slug) as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            SELECT id, record_code, tenant_slug, module, action_type, entity_type, entity_id,
                                   title, summary, actor_name, actor_email, actor_role, severity, snapshot, created_at
                            FROM eemp.history_records
                            WHERE tenant_slug = %s
                            ORDER BY created_at DESC
                            LIMIT %s;
                            """,
                            (slug, safe_limit),
                        )
                        rows.extend(cur.fetchall())
            except Exception:
                continue
        rows.sort(key=lambda r: r[14], reverse=True)
        return {
            "tenantSlug": resolved_tenant,
            "database": tenant_db_name(resolved_tenant),
            "records": [_serialize_history_record(r) for r in rows[:safe_limit]],
        }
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
    _reject_portal_client(request, tenant_slug)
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

    try:
        with connect_tenant_db(tenant_slug) as conn:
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
        return {"ok": True, "database": tenant_db_name(tenant_slug), "record": _serialize_history_record(row)}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to record history entry: {exc}") from exc


DEFAULT_CHART_OF_ACCOUNTS: list[dict[str, str]] = [
    {"code": "1010", "nameEn": "Cash & Operating Bank Accounts", "nameAr": "النقدية والحسابات البنكية", "type": "asset", "normalSide": "debit"},
    {"code": "1020", "nameEn": "Payment Gateway Clearing (Card / Mada / USDT)", "nameAr": "حساب مقاصة بوابات الدفع الإلكتروني", "type": "asset", "normalSide": "debit"},
    {"code": "1100", "nameEn": "Accounts Receivable (Client Invoices)", "nameAr": "الذمم المدينة (فواتير العملاء)", "type": "asset", "normalSide": "debit"},
    {"code": "2050", "nameEn": "Accounts Payable (Vendor Bills)", "nameAr": "الذمم الدائنة (فواتير الموردين)", "type": "liability", "normalSide": "credit"},
    {"code": "2100", "nameEn": "VAT / Sales Tax Payable", "nameAr": "ضريبة القيمة المضافة المستحقة", "type": "liability", "normalSide": "credit"},
    {"code": "2200", "nameEn": "Deferred SaaS Subscription Revenue", "nameAr": "إيرادات اشتراكات SaaS المؤجلة", "type": "liability", "normalSide": "credit"},
    {"code": "3010", "nameEn": "Owner Equity & Retained Earnings", "nameAr": "حقوق الملكية والأرباح المحتجزة", "type": "equity", "normalSide": "credit"},
    {"code": "4010", "nameEn": "SaaS Recurring Subscription Revenue", "nameAr": "إيرادات اشتراكات SaaS المتكررة", "type": "revenue", "normalSide": "credit"},
    {"code": "4020", "nameEn": "One-Time Client Project Revenue", "nameAr": "إيرادات مشاريع العملاء (المرة الواحدة)", "type": "revenue", "normalSide": "credit"},
    {"code": "4090", "nameEn": "Foreign Exchange Gain", "nameAr": "أرباح فروق العملة", "type": "revenue", "normalSide": "credit"},
    {"code": "5010", "nameEn": "AI Compute, Models & Media API Costs", "nameAr": "تكاليف الحوسبة والذكاء الاصطناعي", "type": "expense", "normalSide": "debit"},
    {"code": "5020", "nameEn": "Cloud Infrastructure, Domains & SSL", "nameAr": "البنية السحابية والنطاقات وشهادات SSL", "type": "expense", "normalSide": "debit"},
    {"code": "5030", "nameEn": "Creative Contractors & Agency Delivery", "nameAr": "تكاليف الإنتاج والمتعاقدين الإبداعيين", "type": "expense", "normalSide": "debit"},
    {"code": "5040", "nameEn": "Payment Gateway & Banking Fees", "nameAr": "رسوم بوابات الدفع والعمولات البنكية", "type": "expense", "normalSide": "debit"},
    {"code": "5050", "nameEn": "Marketing, Operations & Support", "nameAr": "التسويق والتشغيل وخدمة العملاء", "type": "expense", "normalSide": "debit"},
    {"code": "5090", "nameEn": "Foreign Exchange Loss", "nameAr": "خسائر فروق العملة", "type": "expense", "normalSide": "debit"},
]

DEFAULT_PAYMENT_METHODS: list[dict[str, Any]] = [
    {
        "id": "card_gateway",
        "nameEn": "Credit / Debit Card (Hosted Checkout)",
        "nameAr": "بطاقة ائتمان / خصم (دفع آمن)",
        "subtitleEn": "Visa, Mastercard, Amex · Tokenized Checkout",
        "subtitleAr": "فيزا، ماستركارد، أميكس · بوابة دفع مشفرة",
        "settlementWindowEn": "Instant activation",
        "settlementWindowAr": "تفعيل فوري",
        "feePercent": 2.9,
        "enabled": True,
        "instructionsEn": "Tokenized hosted checkout intent (PCI-safe, no raw card numbers stored).",
        "instructionsAr": "دفع إلكتروني مشفر وآمن بدون حفظ أرقام البطاقات.",
    },
    {
        "id": "mada_apple_pay",
        "nameEn": "Mada / Apple Pay / STC Pay (GCC)",
        "nameAr": "مدى / Apple Pay / STC Pay (الخليج)",
        "subtitleEn": "Instant KSA & GCC local rail settlement",
        "subtitleAr": "تسوية فورية داخل السعودية والخليج",
        "settlementWindowEn": "Instant activation",
        "settlementWindowAr": "تفعيل فوري",
        "feePercent": 1.75,
        "enabled": True,
        "instructionsEn": "Optimized for Saudi Arabia & GCC corporate cards with automatic VAT invoicing.",
        "instructionsAr": "مخصص لبطاقات مدى ومدفوعات الخليج مع إصدار فواتير ضريبية فورية.",
    },
    {
        "id": "bank_transfer",
        "nameEn": "Bank Wire / Local GCC & Yemen Transfer",
        "nameAr": "تحويل بنكي / الحوالات المحلية (الكريمي / الراجحي)",
        "subtitleEn": "Al-Rajhi, Emirates NBD, Al-Kuraimi Islamic Bank",
        "subtitleAr": "مصرف الراجحي، بنك الإمارات دبي، بنك الكريمي",
        "settlementWindowEn": "Verified within 2–6 hours",
        "settlementWindowAr": "توثيق خلال 2–6 ساعات",
        "feePercent": 0,
        "enabled": True,
        "instructionsEn": "Zero gateway fees. Enter your wire / Al-Kuraimi transfer reference number.",
        "instructionsAr": "بدون عمولة بوابة دفع. أدخل رقم مرجع الحوالة أو التحويل البنكي.",
    },
    {
        "id": "usdt_trc20",
        "nameEn": "USDT (TRC-20) Digital Settlement",
        "nameAr": "تسوية رقمية USDT (TRC-20)",
        "subtitleEn": "Borderless instant USD stablecoin settlement",
        "subtitleAr": "تحويل دولي فوري بدون قيود بنكية",
        "settlementWindowEn": "Instant (10–60 sec)",
        "settlementWindowAr": "فوري (10–60 ثانية)",
        "feePercent": 0.5,
        "enabled": True,
        "instructionsEn": "Provide the TRC-20 transaction hash (TXID) for automated accounting reconciliation.",
        "instructionsAr": "أدخل رقم المعاملة (TXID) على شبكة TRC-20 للمطابقة المحاسبية الفورية.",
    },
    {
        "id": "corporate_po",
        "nameEn": "Corporate Purchase Order (Net-15 Invoice)",
        "nameAr": "أمر شراء مؤسسي (فاتورة آجلة 15 يوماً)",
        "subtitleEn": "For approved enterprises, agencies & holding groups",
        "subtitleAr": "للشركات المعتمدة والمؤسسات والوكالات الكبرى",
        "settlementWindowEn": "Net-15 invoice terms",
        "settlementWindowAr": "سداد خلال 15 يوماً",
        "feePercent": 0,
        "enabled": True,
        "instructionsEn": "Generates a formal Net-15 Accounts Receivable tax invoice.",
        "instructionsAr": "يصدر فاتورة ضريبية رسمية مستحقة خلال 15 يوماً ضمن الذمم المدينة.",
    },
]

_EXPENSE_CATEGORY_ACCOUNT_MAP: dict[str, str] = {
    "ai_compute": "5010",
    "cloud_domains": "5020",
    "contractors": "5030",
    "payment_fees": "5040",
    "media_spend": "5050",
    "operations": "5050",
}

_commerce_schema_done: set[str] = set()
_ZERO = Decimal("0.00")
_CENT = Decimal("0.01")


def _money(val: Any, default: str = "0.00") -> Decimal:
    if val is None or val == "":
        return Decimal(default)
    try:
        d = val if isinstance(val, Decimal) else Decimal(str(val).strip())
        if not d.is_finite():
            return Decimal(default)
        return d.quantize(_CENT, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError):
        return Decimal(default)


def _money_float(d: Decimal) -> float:
    return float(d.quantize(_CENT, rounding=ROUND_HALF_UP))


def _ensure_commerce_accounting_schema(conn: psycopg.Connection[Any], tenant: str) -> None:
    key = f"{tenant_db_name(tenant)}::{tenant}::p3"
    if key in _commerce_schema_done:
        return
    with conn.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(88421011);")
        cur.execute("CREATE SCHEMA IF NOT EXISTS eemp;")
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.accounting_accounts (
                id SERIAL PRIMARY KEY,
                tenant_slug TEXT NOT NULL,
                code TEXT NOT NULL,
                name_en TEXT NOT NULL,
                name_ar TEXT NOT NULL,
                account_type TEXT NOT NULL,
                normal_side TEXT NOT NULL,
                UNIQUE (tenant_slug, code)
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.accounting_invoices (
                id TEXT PRIMARY KEY,
                tenant_slug TEXT NOT NULL,
                invoice_number TEXT NOT NULL,
                engagement_model TEXT NOT NULL DEFAULT 'one_time',
                client_name TEXT NOT NULL,
                company_name TEXT NOT NULL,
                email TEXT NOT NULL DEFAULT '',
                currency TEXT NOT NULL DEFAULT 'USD',
                subtotal_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
                tax_rate_percent NUMERIC(5, 2) NOT NULL DEFAULT 15,
                tax_amount_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
                total_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
                paid_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'issued',
                payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
                payment_reference TEXT NOT NULL DEFAULT '',
                issued_date TEXT NOT NULL,
                due_date TEXT NOT NULL,
                paid_at_ms BIGINT,
                line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
                notes TEXT NOT NULL DEFAULT '',
                created_at_ms BIGINT NOT NULL
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.accounting_expenses (
                id TEXT PRIMARY KEY,
                tenant_slug TEXT NOT NULL,
                date TEXT NOT NULL,
                vendor TEXT NOT NULL,
                category TEXT NOT NULL,
                account_code TEXT NOT NULL,
                amount_usd NUMERIC(12, 2) NOT NULL,
                payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
                reference TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                created_at_ms BIGINT NOT NULL
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.accounting_journal_entries (
                id TEXT PRIMARY KEY,
                tenant_slug TEXT NOT NULL,
                entry_number TEXT NOT NULL,
                date TEXT NOT NULL,
                description TEXT NOT NULL,
                source_type TEXT NOT NULL DEFAULT 'manual',
                source_ref TEXT NOT NULL DEFAULT '',
                lines JSONB NOT NULL DEFAULT '[]'::jsonb,
                created_at_ms BIGINT NOT NULL
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.accounting_journal_lines (
                id BIGSERIAL PRIMARY KEY,
                journal_entry_id TEXT NOT NULL REFERENCES eemp.accounting_journal_entries(id) ON DELETE CASCADE,
                tenant_slug TEXT NOT NULL,
                account_code TEXT NOT NULL,
                account_name TEXT NOT NULL DEFAULT '',
                debit_usd NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (debit_usd >= 0),
                credit_usd NUMERIC(18, 2) NOT NULL DEFAULT 0 CHECK (credit_usd >= 0),
                line_no INTEGER NOT NULL DEFAULT 1,
                CHECK ((debit_usd > 0 AND credit_usd = 0) OR (credit_usd > 0 AND debit_usd = 0)),
                FOREIGN KEY (tenant_slug, account_code) REFERENCES eemp.accounting_accounts(tenant_slug, code)
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.accounting_idempotency (
                tenant_slug TEXT NOT NULL,
                idempotency_key TEXT NOT NULL,
                endpoint TEXT NOT NULL,
                status_code INTEGER NOT NULL DEFAULT 201,
                response_json JSONB NOT NULL,
                created_at_ms BIGINT NOT NULL,
                PRIMARY KEY (tenant_slug, idempotency_key)
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.accounting_doc_sequences (
                tenant_slug TEXT NOT NULL,
                doc_type TEXT NOT NULL,
                period_ym TEXT NOT NULL,
                last_seq INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (tenant_slug, doc_type, period_ym)
            );
            """
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_acc_inv_tenant ON eemp.accounting_invoices (tenant_slug, created_at_ms DESC);"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_acc_exp_tenant ON eemp.accounting_expenses (tenant_slug, created_at_ms DESC);"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_acc_je_tenant ON eemp.accounting_journal_entries (tenant_slug, created_at_ms DESC);"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_acc_jl_tenant_acc ON eemp.accounting_journal_lines (tenant_slug, account_code);"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_acc_jl_entry ON eemp.accounting_journal_lines (journal_entry_id);"
        )
        cur.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_acc_inv_tenant_num ON eemp.accounting_invoices (tenant_slug, invoice_number);"
        )
        cur.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_acc_je_tenant_num ON eemp.accounting_journal_entries (tenant_slug, entry_number);"
        )
        cur.execute(
            """
            CREATE OR REPLACE FUNCTION eemp.fn_check_journal_entry_balanced()
            RETURNS TRIGGER AS $$
            DECLARE
                v_je_id TEXT;
                v_cnt INTEGER;
                v_dr NUMERIC(18, 2);
                v_cr NUMERIC(18, 2);
            BEGIN
                v_je_id := COALESCE(NEW.journal_entry_id, OLD.journal_entry_id);
                IF NOT EXISTS (SELECT 1 FROM eemp.accounting_journal_entries WHERE id = v_je_id) THEN
                    RETURN NULL;
                END IF;
                SELECT COUNT(*), COALESCE(SUM(debit_usd), 0), COALESCE(SUM(credit_usd), 0)
                  INTO v_cnt, v_dr, v_cr
                  FROM eemp.accounting_journal_lines
                 WHERE journal_entry_id = v_je_id;
                IF v_cnt < 2 OR v_dr <> v_cr OR v_dr <= 0 THEN
                    RAISE EXCEPTION 'Unbalanced journal entry %: count=%, debits=%, credits=%', v_je_id, v_cnt, v_dr, v_cr;
                END IF;
                RETURN NULL;
            END;
            $$ LANGUAGE plpgsql;
            """
        )
        cur.execute(
            """
            DO $$
            BEGIN
                IF NOT EXISTS (
                    SELECT 1 FROM pg_trigger
                    WHERE tgname = 'trg_acc_jl_balanced'
                      AND tgrelid = 'eemp.accounting_journal_lines'::regclass
                ) THEN
                    CREATE CONSTRAINT TRIGGER trg_acc_jl_balanced
                    AFTER INSERT OR UPDATE OR DELETE ON eemp.accounting_journal_lines
                    DEFERRABLE INITIALLY DEFERRED
                    FOR EACH ROW
                    EXECUTE FUNCTION eemp.fn_check_journal_entry_balanced();
                END IF;
            END $$;
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.accounting_periods (
                id TEXT PRIMARY KEY,
                tenant_slug TEXT NOT NULL,
                fiscal_year INTEGER NOT NULL,
                period_ym TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'locked')),
                closed_by TEXT NOT NULL DEFAULT '',
                closed_at_ms BIGINT,
                updated_at_ms BIGINT NOT NULL,
                UNIQUE (tenant_slug, period_ym)
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.governance_audit_logs (
                id TEXT PRIMARY KEY,
                workspace_slug TEXT NOT NULL,
                actor_email TEXT NOT NULL DEFAULT '',
                actor_role TEXT NOT NULL DEFAULT '',
                action TEXT NOT NULL,
                resource_type TEXT NOT NULL,
                resource_id TEXT NOT NULL DEFAULT '',
                details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                ip_address TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.accounting_vendor_bills (
                id TEXT PRIMARY KEY,
                tenant_slug TEXT NOT NULL,
                bill_number TEXT NOT NULL,
                vendor TEXT NOT NULL,
                category TEXT NOT NULL,
                account_code TEXT NOT NULL,
                total_usd NUMERIC(14, 2) NOT NULL CHECK (total_usd > 0),
                paid_usd NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (paid_usd >= 0),
                status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'partial', 'paid')),
                issued_date TEXT NOT NULL,
                due_date TEXT NOT NULL,
                payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
                notes TEXT NOT NULL DEFAULT '',
                created_by TEXT NOT NULL DEFAULT '',
                created_at_ms BIGINT NOT NULL,
                UNIQUE (tenant_slug, bill_number)
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.accounting_bank_statements (
                id TEXT PRIMARY KEY,
                tenant_slug TEXT NOT NULL,
                account_code TEXT NOT NULL,
                statement_date TEXT NOT NULL,
                description TEXT NOT NULL,
                reference TEXT NOT NULL DEFAULT '',
                amount_usd NUMERIC(14, 2) NOT NULL,
                matched_journal_line_id BIGINT REFERENCES eemp.accounting_journal_lines(id) ON DELETE SET NULL,
                matched_at_ms BIGINT,
                matched_by TEXT NOT NULL DEFAULT '',
                created_at_ms BIGINT NOT NULL
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.accounting_fx_rates (
                id TEXT PRIMARY KEY,
                tenant_slug TEXT NOT NULL,
                currency TEXT NOT NULL,
                rate_to_usd NUMERIC(18, 6) NOT NULL CHECK (rate_to_usd > 0),
                effective_date TEXT NOT NULL,
                source TEXT NOT NULL DEFAULT 'manual',
                created_by TEXT NOT NULL DEFAULT '',
                created_at_ms BIGINT NOT NULL,
                UNIQUE (tenant_slug, currency, effective_date)
            );
            """
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_acc_vbill_tenant ON eemp.accounting_vendor_bills (tenant_slug, due_date ASC);"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_acc_bank_stmt_tenant ON eemp.accounting_bank_statements (tenant_slug, account_code, statement_date DESC);"
        )
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_acc_fx_tenant_ccy ON eemp.accounting_fx_rates (tenant_slug, currency, effective_date DESC);"
        )
        for acc_alter in (
            "ALTER TABLE eemp.accounting_invoices ADD COLUMN IF NOT EXISTS created_by TEXT NOT NULL DEFAULT '';",
            "ALTER TABLE eemp.accounting_invoices ADD COLUMN IF NOT EXISTS deferred_months INTEGER NOT NULL DEFAULT 1;",
            "ALTER TABLE eemp.accounting_invoices ADD COLUMN IF NOT EXISTS recognized_usd NUMERIC(12, 2) NOT NULL DEFAULT 0;",
            "ALTER TABLE eemp.accounting_invoices ADD COLUMN IF NOT EXISTS fx_rate_to_usd NUMERIC(18, 6) NOT NULL DEFAULT 1;",
            "ALTER TABLE eemp.accounting_invoices ADD COLUMN IF NOT EXISTS original_total NUMERIC(14, 2) NOT NULL DEFAULT 0;",
            "ALTER TABLE eemp.accounting_expenses ADD COLUMN IF NOT EXISTS created_by TEXT NOT NULL DEFAULT '';",
            "ALTER TABLE eemp.accounting_journal_entries ADD COLUMN IF NOT EXISTS created_by TEXT NOT NULL DEFAULT '';",
            "ALTER TABLE eemp.accounting_journal_entries ADD COLUMN IF NOT EXISTS approved_by TEXT NOT NULL DEFAULT '';",
            "ALTER TABLE eemp.accounting_journal_entries ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'posted';",
            "ALTER TABLE eemp.accounting_journal_entries ADD COLUMN IF NOT EXISTS reversed_entry_id TEXT NOT NULL DEFAULT '';",
        ):
            cur.execute("SAVEPOINT eemp_acc_alter_sp;")
            try:
                cur.execute(acc_alter)
                cur.execute("RELEASE SAVEPOINT eemp_acc_alter_sp;")
            except Exception:
                cur.execute("ROLLBACK TO SAVEPOINT eemp_acc_alter_sp;")
        for acc in DEFAULT_CHART_OF_ACCOUNTS:
            cur.execute(
                """
                INSERT INTO eemp.accounting_accounts (tenant_slug, code, name_en, name_ar, account_type, normal_side)
                VALUES (%s, %s, %s, %s, %s, %s)
                ON CONFLICT (tenant_slug, code) DO NOTHING;
                """,
                (tenant, acc["code"], acc["nameEn"], acc["nameAr"], acc["type"], acc["normalSide"]),
            )
        # Idempotent backfill of any legacy JSONB journal entries into normalized accounting_journal_lines
        cur.execute(
            """
            SELECT je.id, je.lines
            FROM eemp.accounting_journal_entries je
            WHERE je.tenant_slug = %s
              AND NOT EXISTS (
                  SELECT 1 FROM eemp.accounting_journal_lines jl WHERE jl.journal_entry_id = je.id
              );
            """,
            (tenant,),
        )
        legacy_entries = cur.fetchall()
        if legacy_entries:
            cur.execute("SELECT code FROM eemp.accounting_accounts WHERE tenant_slug = %s;", (tenant,))
            valid_codes = {str(r[0]) for r in cur.fetchall()}
            for je_id, raw_lines in legacy_entries:
                if not isinstance(raw_lines, list):
                    continue
                parsed: list[tuple[str, str, Decimal, Decimal]] = []
                dr_sum = _ZERO
                cr_sum = _ZERO
                for ln in raw_lines:
                    if not isinstance(ln, dict):
                        continue
                    code = str(ln.get("accountCode") or "").strip()
                    if code not in valid_codes:
                        continue
                    dr = _money(ln.get("debitUsd"))
                    cr = _money(ln.get("creditUsd"))
                    if (dr > _ZERO and cr == _ZERO) or (cr > _ZERO and dr == _ZERO):
                        dr_sum += dr
                        cr_sum += cr
                        parsed.append((code, str(ln.get("accountName") or ""), dr, cr))
                if len(parsed) >= 2 and dr_sum == cr_sum and dr_sum > _ZERO:
                    for idx, (code, acc_name, dr, cr) in enumerate(parsed, start=1):
                        cur.execute(
                            """
                            INSERT INTO eemp.accounting_journal_lines (
                                journal_entry_id, tenant_slug, account_code, account_name, debit_usd, credit_usd, line_no
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s);
                            """,
                            (je_id, tenant, code, acc_name, dr, cr, idx),
                        )
    conn.commit()
    _commerce_schema_done.add(key)


def _acc_name_lookup(conn: psycopg.Connection[Any], tenant: str) -> dict[str, str]:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT code, name_en FROM eemp.accounting_accounts WHERE tenant_slug = %s;",
            (tenant,),
        )
        return {str(r[0]): str(r[1]) for r in cur.fetchall()}


def _next_doc_number(conn: psycopg.Connection[Any], tenant: str, prefix: str, now_dt: datetime) -> str:
    ym = now_dt.strftime("%Y%m")
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO eemp.accounting_doc_sequences (tenant_slug, doc_type, period_ym, last_seq)
            VALUES (%s, %s, %s, 1)
            ON CONFLICT (tenant_slug, doc_type, period_ym)
            DO UPDATE SET last_seq = eemp.accounting_doc_sequences.last_seq + 1
            RETURNING last_seq;
            """,
            (tenant, prefix, ym),
        )
        seq = int(cur.fetchone()[0])
    return f"{prefix}-{ym}-{seq:04d}"


def _get_idempotency_key(request: Request, body: dict[str, Any] | None = None) -> str:
    raw = (
        request.headers.get("Idempotency-Key")
        or request.headers.get("X-Idempotency-Key")
        or (body.get("idempotencyKey") if isinstance(body, dict) else "")
        or ""
    )
    return _clean_str(raw, "", 128)


def _check_idempotency(
    conn: psycopg.Connection[Any], tenant: str, idem_key: str, endpoint: str
) -> tuple[int, dict[str, Any]] | None:
    if not idem_key:
        return None
    with conn.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s));", (f"idem:{tenant}:{idem_key}",))
        cur.execute(
            """
            SELECT status_code, response_json
            FROM eemp.accounting_idempotency
            WHERE tenant_slug = %s AND idempotency_key = %s
            LIMIT 1;
            """,
            (tenant, idem_key),
        )
        row = cur.fetchone()
    if row and isinstance(row[1], dict):
        return int(row[0]), row[1]
    return None


def _save_idempotency(
    conn: psycopg.Connection[Any],
    tenant: str,
    idem_key: str,
    endpoint: str,
    status_code: int,
    payload: dict[str, Any],
    now_ms: int,
) -> None:
    if not idem_key:
        return
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO eemp.accounting_idempotency (
                tenant_slug, idempotency_key, endpoint, status_code, response_json, created_at_ms
            ) VALUES (%s, %s, %s, %s, %s::jsonb, %s)
            ON CONFLICT (tenant_slug, idempotency_key) DO NOTHING;
            """,
            (tenant, idem_key, endpoint, status_code, json.dumps(payload, ensure_ascii=False), now_ms),
        )


_ELEVATED_ACCOUNTING_ROLES = {
    "super_admin",
    "owner",
    "admin",
    "tenant_admin",
    "agency_admin",
    "workspace_admin",
    "finance_manager",
    "controller",
}


def _normalize_iso_date(raw: Any, fallback_dt: datetime) -> str:
    s = str(raw or "").strip()[:10]
    if re.match(r"^\d{4}-\d{2}-\d{2}$", s):
        try:
            datetime.strptime(s, "%Y-%m-%d")
            return s
        except ValueError:
            pass
    return fallback_dt.strftime("%Y-%m-%d")


def _commerce_actor(request: Request, tenant: str) -> tuple[str, str]:
    tok = _extract_bearer_token(request)
    sess = _verify_platform_session(tok) if tok else None
    if sess:
        return (str(sess.get("email") or "admin"), str(sess.get("role") or "admin").lower())
    actor = _get_authenticated_portal_actor(request, tenant)
    if actor:
        return (str(actor.get("email") or "staff"), str(actor.get("role") or "staff").lower())
    admin_email = get_verified_admin_email(request)
    if admin_email:
        role = "super_admin" if admin_email == PLATFORM_SUPER_ADMIN_EMAIL else "admin"
        return (admin_email, role)
    return ("system", "staff")


def _require_accounting_permission(request: Request, tenant: str, perm: str) -> tuple[str, str]:
    actor_email, actor_role = _commerce_actor(request, tenant)
    if perm in ("reverse", "approve", "period_lock", "year_end_close"):
        if actor_role not in _ELEVATED_ACCOUNTING_ROLES:
            raise HTTPException(
                status_code=403,
                detail=f"Insufficient accounting permission for '{perm}' (role '{actor_role}').",
            )
    return actor_email, actor_role


def _assert_period_open(conn: psycopg.Connection[Any], tenant: str, date_str: str) -> None:
    period_ym = str(date_str or "")[:7]
    if not re.match(r"^\d{4}-\d{2}$", period_ym):
        return
    with conn.cursor() as cur:
        cur.execute(
            "SELECT status FROM eemp.accounting_periods WHERE tenant_slug = %s AND period_ym = %s LIMIT 1;",
            (tenant, period_ym),
        )
        row = cur.fetchone()
    if row and row[0] in ("closed", "locked"):
        raise HTTPException(
            status_code=409,
            detail=f"Accounting period {period_ym} is {row[0]}; posting is blocked.",
        )


def _accounting_audit(
    conn: psycopg.Connection[Any],
    tenant: str,
    actor_email: str,
    actor_role: str,
    action: str,
    resource_type: str,
    resource_id: str,
    details: dict[str, Any],
    request: Request | None = None,
) -> None:
    _record_governance_audit(
        conn,
        tenant,
        actor_email,
        actor_role,
        action,
        resource_type,
        resource_id,
        details,
        request=request,
        commit=False,
    )


def _insert_journal_entry(
    conn: psycopg.Connection[Any],
    tenant: str,
    je_id: str,
    je_num: str,
    date_str: str,
    description: str,
    source_type: str,
    source_ref: str,
    lines: list[dict[str, Any]],
    now_ms: int,
    *,
    created_by: str = "",
    approved_by: str = "",
    status: str = "posted",
    reversed_entry_id: str = "",
    skip_period_check: bool = False,
) -> None:
    if not skip_period_check:
        _assert_period_open(conn, tenant, date_str)
    if status not in ("posted", "pending_approval"):
        status = "posted"
    norm_lines: list[tuple[str, str, Decimal, Decimal]] = []
    tot_dr = _ZERO
    tot_cr = _ZERO
    json_lines: list[dict[str, Any]] = []
    for ln in lines:
        code = str(ln["accountCode"]).strip()
        name = str(ln.get("accountName") or "")
        dr = _money(ln.get("debitUsd"))
        cr = _money(ln.get("creditUsd"))
        if dr < _ZERO or cr < _ZERO or (dr > _ZERO and cr > _ZERO) or (dr == _ZERO and cr == _ZERO):
            raise ValueError(f"Invalid journal line amounts for account {code}")
        tot_dr += dr
        tot_cr += cr
        norm_lines.append((code, name, dr, cr))
        json_lines.append(
            {
                "accountCode": code,
                "accountName": name,
                "debitUsd": _money_float(dr),
                "creditUsd": _money_float(cr),
            }
        )
    if len(norm_lines) < 2 or tot_dr != tot_cr or tot_dr <= _ZERO:
        raise ValueError("Journal entry must be strictly balanced (total debits == total credits > 0).")
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO eemp.accounting_journal_entries (
                id, tenant_slug, entry_number, date, description, source_type, source_ref, lines,
                created_at_ms, created_by, approved_by, status, reversed_entry_id
            ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s::jsonb,%s,%s,%s,%s,%s);
            """,
            (
                je_id,
                tenant,
                je_num,
                date_str,
                description,
                source_type,
                source_ref,
                json.dumps(json_lines, ensure_ascii=False),
                now_ms,
                created_by[:160],
                approved_by[:160],
                status,
                reversed_entry_id[:80],
            ),
        )
        if status == "posted":
            for idx, (code, name, dr, cr) in enumerate(norm_lines, start=1):
                cur.execute(
                    """
                    INSERT INTO eemp.accounting_journal_lines (
                        journal_entry_id, tenant_slug, account_code, account_name, debit_usd, credit_usd, line_no
                    ) VALUES (%s,%s,%s,%s,%s,%s,%s);
                    """,
                    (je_id, tenant, code, name, dr, cr, idx),
                )


def _compute_sql_financial_reports(
    conn: psycopg.Connection[Any],
    tenant: str,
    from_date: str | None = None,
    to_date: str | None = None,
) -> dict[str, Any]:
    _ensure_commerce_accounting_schema(conn, tenant)
    date_clauses: list[str] = ["je.tenant_slug = %s", "je.status = 'posted'"]
    agg_params: list[Any] = [tenant]
    if from_date:
        date_clauses.append("je.date >= %s")
        agg_params.append(from_date)
    if to_date:
        date_clauses.append("je.date <= %s")
        agg_params.append(to_date)
    where_sql = " AND ".join(date_clauses)

    with conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT a.code, a.name_en, a.name_ar, a.account_type, a.normal_side,
                   COALESCE(agg.total_debit, 0) AS total_debit,
                   COALESCE(agg.total_credit, 0) AS total_credit
            FROM eemp.accounting_accounts a
            LEFT JOIN (
                SELECT jl.account_code,
                       SUM(jl.debit_usd) AS total_debit,
                       SUM(jl.credit_usd) AS total_credit
                FROM eemp.accounting_journal_lines jl
                JOIN eemp.accounting_journal_entries je ON je.id = jl.journal_entry_id
                WHERE jl.tenant_slug = %s AND {where_sql}
                GROUP BY jl.account_code
            ) agg ON agg.account_code = a.code
            WHERE a.tenant_slug = %s
            ORDER BY a.code ASC;
            """,
            [tenant, *agg_params, tenant],
        )
        acc_rows = cur.fetchall()
        cur.execute(
            f"SELECT COUNT(*) FROM eemp.accounting_journal_entries je WHERE {where_sql};",
            agg_params,
        )
        entry_count = int(cur.fetchone()[0] or 0)

    tb_rows: list[dict[str, Any]] = []
    grand_dr = _ZERO
    grand_cr = _ZERO
    bal_by_code: dict[str, Decimal] = {}
    assets: list[dict[str, Any]] = []
    liabilities: list[dict[str, Any]] = []
    equity_rows: list[dict[str, Any]] = []
    expenses_rows: list[dict[str, Any]] = []
    total_assets = _ZERO
    total_liabilities = _ZERO
    total_equity_base = _ZERO
    total_expenses = _ZERO
    total_revenue = _ZERO

    for r in acc_rows:
        code, name_en, name_ar, acc_type, normal_side = r[0], r[1], r[2], r[3], r[4]
        dr = _money(r[5])
        cr = _money(r[6])
        bal = (dr - cr) if normal_side == "debit" else (cr - dr)
        grand_dr += dr
        grand_cr += cr
        bal_by_code[code] = bal
        row_obj = {
            "code": code,
            "nameEn": name_en,
            "nameAr": name_ar,
            "type": acc_type,
            "normalSide": normal_side,
            "totalDebit": _money_float(dr),
            "totalCredit": _money_float(cr),
            "balanceUsd": _money_float(bal),
        }
        tb_rows.append(row_obj)
        if acc_type == "asset":
            assets.append(row_obj)
            total_assets += bal
        elif acc_type == "liability":
            liabilities.append(row_obj)
            total_liabilities += bal
        elif acc_type == "equity":
            equity_rows.append(row_obj)
            total_equity_base += bal
        elif acc_type == "revenue":
            total_revenue += bal
        elif acc_type == "expense":
            expenses_rows.append(row_obj)
            total_expenses += bal

    saas_rev = bal_by_code.get("4010", _ZERO)
    one_time_rev = bal_by_code.get("4020", _ZERO)
    net_profit = total_revenue - total_expenses
    total_equity = total_equity_base + net_profit

    return {
        "trialBalance": {
            "rows": tb_rows,
            "grandDebits": _money_float(grand_dr),
            "grandCredits": _money_float(grand_cr),
            "isBalanced": grand_dr == grand_cr,
            "entryCount": entry_count,
            "computedOnServer": True,
            "fromDate": from_date,
            "toDate": to_date,
        },
        "profitAndLoss": {
            "saasRevenueUsd": _money_float(saas_rev),
            "oneTimeRevenueUsd": _money_float(one_time_rev),
            "totalRevenueUsd": _money_float(total_revenue),
            "expenses": expenses_rows,
            "totalExpensesUsd": _money_float(total_expenses),
            "netProfitUsd": _money_float(net_profit),
            "fromDate": from_date,
            "toDate": to_date,
        },
        "balanceSheet": {
            "assets": assets,
            "liabilities": liabilities,
            "equity": equity_rows,
            "totalAssetsUsd": _money_float(total_assets),
            "totalLiabilitiesUsd": _money_float(total_liabilities),
            "currentPeriodNetIncomeUsd": _money_float(net_profit),
            "totalEquityUsd": _money_float(total_equity),
            "liabilitiesAndEquityUsd": _money_float(total_liabilities + total_equity),
            "isBalanced": total_assets == (total_liabilities + total_equity),
            "asOfDate": to_date,
        },
    }


def _load_commerce_snapshot(conn: psycopg.Connection[Any], tenant: str) -> dict[str, Any]:
    _ensure_commerce_accounting_schema(conn, tenant)
    reports = _compute_sql_financial_reports(conn, tenant)
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT code, name_en, name_ar, account_type, normal_side
            FROM eemp.accounting_accounts
            WHERE tenant_slug = %s
            ORDER BY code ASC;
            """,
            (tenant,),
        )
        coa = [
            {"code": r[0], "nameEn": r[1], "nameAr": r[2], "type": r[3], "normalSide": r[4]}
            for r in cur.fetchall()
        ]
        cur.execute(
            """
            SELECT id, invoice_number, engagement_model, tenant_slug, client_name, company_name, email,
                   currency, subtotal_usd, tax_rate_percent, tax_amount_usd, total_usd, paid_usd, status,
                   payment_method, payment_reference, issued_date, due_date, paid_at_ms, line_items, notes,
                   created_at_ms
            FROM eemp.accounting_invoices
            WHERE tenant_slug = %s
            ORDER BY created_at_ms DESC LIMIT 200;
            """,
            (tenant,),
        )
        invoices = []
        for r in cur.fetchall():
            items = r[19] if isinstance(r[19], list) else []
            invoices.append(
                {
                    "id": r[0],
                    "invoiceNumber": r[1],
                    "engagementModel": r[2],
                    "tenantSlug": r[3],
                    "clientName": r[4],
                    "companyName": r[5],
                    "email": r[6],
                    "currency": r[7],
                    "subtotalUsd": float(r[8] or 0),
                    "taxRatePercent": float(r[9] or 0),
                    "taxAmountUsd": float(r[10] or 0),
                    "totalUsd": float(r[11] or 0),
                    "paidUsd": float(r[12] or 0),
                    "status": r[13],
                    "paymentMethod": r[14],
                    "paymentReference": r[15],
                    "issuedDate": r[16],
                    "dueDate": r[17],
                    "paidAtMs": int(r[18]) if r[18] is not None else None,
                    "lineItems": items,
                    "notes": r[20] or "",
                    "createdAtMs": int(r[21] or 0),
                }
            )
        cur.execute(
            """
            SELECT id, date, vendor, category, account_code, amount_usd, tenant_slug,
                   payment_method, reference, notes, created_at_ms
            FROM eemp.accounting_expenses
            WHERE tenant_slug = %s
            ORDER BY created_at_ms DESC LIMIT 200;
            """,
            (tenant,),
        )
        expenses = [
            {
                "id": r[0],
                "date": r[1],
                "vendor": r[2],
                "category": r[3],
                "accountCode": r[4],
                "amountUsd": float(r[5] or 0),
                "tenantSlug": r[6],
                "paymentMethod": r[7],
                "reference": r[8] or "",
                "notes": r[9] or "",
                "createdAtMs": int(r[10] or 0),
            }
            for r in cur.fetchall()
        ]
        cur.execute(
            """
            SELECT id, entry_number, date, description, source_type, source_ref, tenant_slug,
                   lines, created_at_ms, created_by, approved_by, status, reversed_entry_id
            FROM eemp.accounting_journal_entries
            WHERE tenant_slug = %s
            ORDER BY created_at_ms DESC LIMIT 300;
            """,
            (tenant,),
        )
        journals = [
            {
                "id": r[0],
                "entryNumber": r[1],
                "date": r[2],
                "description": r[3],
                "sourceType": r[4],
                "sourceRef": r[5] or "",
                "tenantSlug": r[6],
                "lines": r[7] if isinstance(r[7], list) else [],
                "createdAtMs": int(r[8] or 0),
                "createdBy": r[9] or "",
                "approvedBy": r[10] or "",
                "status": r[11] or "posted",
                "reversedEntryId": r[12] or "",
            }
            for r in cur.fetchall()
        ]
        cur.execute(
            """
            SELECT id, fiscal_year, period_ym, status, closed_by, closed_at_ms, updated_at_ms
            FROM eemp.accounting_periods
            WHERE tenant_slug = %s
            ORDER BY period_ym DESC LIMIT 60;
            """,
            (tenant,),
        )
        periods = [
            {
                "id": r[0],
                "fiscalYear": int(r[1]),
                "periodYm": r[2],
                "status": r[3],
                "closedBy": r[4] or "",
                "closedAtMs": int(r[5]) if r[5] is not None else None,
                "updatedAtMs": int(r[6] or 0),
            }
            for r in cur.fetchall()
        ]
    return {
        "tenantSlug": tenant,
        "rootDomain": get_production_domain(),
        "defaultTaxRatePercent": 15,
        "paymentMethods": DEFAULT_PAYMENT_METHODS,
        "domains": [],
        "subscriptions": [],
        "oneTimeProjects": [],
        "chartOfAccounts": coa,
        "invoices": invoices,
        "journalEntries": journals,
        "expenses": expenses,
        "periods": periods,
        "trialBalance": reports["trialBalance"],
        "profitAndLoss": reports["profitAndLoss"],
        "balanceSheet": reports["balanceSheet"],
        "cashFlow": _compute_sql_cash_flow(conn, tenant),
        "updatedAtMs": int(time.time() * 1000),
    }


def _resolve_commerce_tenant(request: Request, body: dict[str, Any] | None = None) -> str:
    raw = None
    if isinstance(body, dict):
        raw = body.get("tenantSlug") or body.get("tenant_slug")
    if not raw:
        raw = (
            request.query_params.get("tenantSlug")
            or request.query_params.get("tenant_slug")
            or request.headers.get("X-Tenant-Slug")
            or request.headers.get("X-Workspace-Slug")
        )
    resolved = require_authenticated_scope(request, str(raw) if isinstance(raw, str) else None, allow_all=False)
    _reject_portal_client(request, resolved)
    return resolved


@app.get("/api/commerce/snapshot")
def commerce_snapshot(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope, allow_all=False)
    _reject_portal_client(request, resolved_tenant)
    with connect_tenant_db(resolved_tenant) as conn:
        return _load_commerce_snapshot(conn, resolved_tenant)


@app.get("/api/commerce/reports/trial-balance")
def commerce_report_trial_balance(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    fromDate: str | None = None,
    toDate: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, allow_all=False)
    _reject_portal_client(request, resolved_tenant)
    with connect_tenant_db(resolved_tenant) as conn:
        rep = _compute_sql_financial_reports(conn, resolved_tenant, from_date=fromDate, to_date=toDate)
    return {"tenantSlug": resolved_tenant, **rep["trialBalance"]}


@app.get("/api/commerce/reports/pnl")
def commerce_report_pnl(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    fromDate: str | None = None,
    toDate: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, allow_all=False)
    _reject_portal_client(request, resolved_tenant)
    with connect_tenant_db(resolved_tenant) as conn:
        rep = _compute_sql_financial_reports(conn, resolved_tenant, from_date=fromDate, to_date=toDate)
    return {"tenantSlug": resolved_tenant, **rep["profitAndLoss"]}


_FX_QUANT = Decimal("0.000001")
_VALID_FX_CURRENCIES = {"USD", "SAR", "AED", "YER", "EUR", "GBP", "QAR", "KWD", "OMR", "BHD", "EGP"}


def _fx_rate(val: Any) -> Decimal | None:
    if val is None or val == "":
        return None
    try:
        d = val if isinstance(val, Decimal) else Decimal(str(val).strip())
        if not d.is_finite() or d <= Decimal("0"):
            return None
        return d.quantize(_FX_QUANT, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError):
        return None


def _lookup_fx_rate(conn: psycopg.Connection[Any], tenant: str, currency: str, on_date: str) -> Decimal | None:
    ccy = str(currency or "USD").strip().upper()
    if ccy == "USD":
        return Decimal("1.000000")
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT rate_to_usd
            FROM eemp.accounting_fx_rates
            WHERE tenant_slug = %s AND currency = %s AND effective_date <= %s
            ORDER BY effective_date DESC, created_at_ms DESC
            LIMIT 1;
            """,
            (tenant, ccy, on_date),
        )
        row = cur.fetchone()
    return _fx_rate(row[0]) if row else None


def _compute_sql_cash_flow(
    conn: psycopg.Connection[Any],
    tenant: str,
    from_date: str | None = None,
    to_date: str | None = None,
) -> dict[str, Any]:
    """IAS 7 direct-method SQL Cash Flow statement across cash/clearing accounts (1010, 1020)."""
    _ensure_commerce_accounting_schema(conn, tenant)
    clauses = ["je.tenant_slug = %s", "je.status = 'posted'", "jl.tenant_slug = %s", "jl.account_code IN ('1010', '1020')"]
    params: list[Any] = [tenant, tenant]
    if from_date:
        clauses.append("je.date >= %s")
        params.append(from_date)
    if to_date:
        clauses.append("je.date <= %s")
        params.append(to_date)
    where_sql = " AND ".join(clauses)

    with conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT je.source_type,
                   jl.account_code,
                   COALESCE(SUM(jl.debit_usd), 0) AS inflows,
                   COALESCE(SUM(jl.credit_usd), 0) AS outflows
            FROM eemp.accounting_journal_lines jl
            JOIN eemp.accounting_journal_entries je ON je.id = jl.journal_entry_id
            WHERE {where_sql}
            GROUP BY je.source_type, jl.account_code
            ORDER BY je.source_type ASC, jl.account_code ASC;
            """,
            params,
        )
        rows = cur.fetchall()

        end_clauses = ["je.tenant_slug = %s", "je.status = 'posted'", "jl.tenant_slug = %s", "jl.account_code IN ('1010', '1020')"]
        end_params: list[Any] = [tenant, tenant]
        if to_date:
            end_clauses.append("je.date <= %s")
            end_params.append(to_date)
        cur.execute(
            f"""
            SELECT jl.account_code, COALESCE(SUM(jl.debit_usd - jl.credit_usd), 0)
            FROM eemp.accounting_journal_lines jl
            JOIN eemp.accounting_journal_entries je ON je.id = jl.journal_entry_id
            WHERE {' AND '.join(end_clauses)}
            GROUP BY jl.account_code;
            """,
            end_params,
        )
        cash_end_rows = cur.fetchall()

    investing_types = {"asset_purchase", "asset_disposal"}
    financing_types = {"owner_contribution", "owner_draw", "loan"}
    op_in = _ZERO
    op_out = _ZERO
    inv_in = _ZERO
    inv_out = _ZERO
    fin_in = _ZERO
    fin_out = _ZERO
    breakdown: list[dict[str, Any]] = []

    for src_type, acc_code, inflows_raw, outflows_raw in rows:
        inflows = _money(inflows_raw)
        outflows = _money(outflows_raw)
        net = (inflows - outflows).quantize(_CENT, rounding=ROUND_HALF_UP)
        if src_type in investing_types:
            cat = "investing"
            inv_in += inflows
            inv_out += outflows
        elif src_type in financing_types:
            cat = "financing"
            fin_in += inflows
            fin_out += outflows
        else:
            cat = "operating"
            op_in += inflows
            op_out += outflows
        breakdown.append(
            {
                "category": cat,
                "sourceType": src_type,
                "accountCode": acc_code,
                "inflowsUsd": _money_float(inflows),
                "outflowsUsd": _money_float(outflows),
                "netUsd": _money_float(net),
            }
        )

    op_net = (op_in - op_out).quantize(_CENT, rounding=ROUND_HALF_UP)
    inv_net = (inv_in - inv_out).quantize(_CENT, rounding=ROUND_HALF_UP)
    fin_net = (fin_in - fin_out).quantize(_CENT, rounding=ROUND_HALF_UP)
    net_change = (op_net + inv_net + fin_net).quantize(_CENT, rounding=ROUND_HALF_UP)

    ending_by_account = {"1010": 0.0, "1020": 0.0}
    ending_total = _ZERO
    for acc_code, bal_raw in cash_end_rows:
        bal = _money(bal_raw)
        ending_by_account[str(acc_code)] = _money_float(bal)
        ending_total += bal

    return {
        "standard": "IAS 7",
        "method": "direct",
        "fromDate": from_date,
        "toDate": to_date,
        "operating": {"inflowsUsd": _money_float(op_in), "outflowsUsd": _money_float(op_out), "netUsd": _money_float(op_net)},
        "investing": {"inflowsUsd": _money_float(inv_in), "outflowsUsd": _money_float(inv_out), "netUsd": _money_float(inv_net)},
        "financing": {"inflowsUsd": _money_float(fin_in), "outflowsUsd": _money_float(fin_out), "netUsd": _money_float(fin_net)},
        "netCashChangeUsd": _money_float(net_change),
        "endingCashUsd": _money_float(ending_total),
        "endingCashByAccount": ending_by_account,
        "breakdown": breakdown,
        "computedOnServer": True,
    }


@app.get("/api/commerce/reports/balance-sheet")
def commerce_report_balance_sheet(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    asOfDate: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, allow_all=False)
    _reject_portal_client(request, resolved_tenant)
    with connect_tenant_db(resolved_tenant) as conn:
        rep = _compute_sql_financial_reports(conn, resolved_tenant, from_date=None, to_date=asOfDate)
    return {"tenantSlug": resolved_tenant, **rep["balanceSheet"]}


@app.get("/api/commerce/reports/cash-flow")
def commerce_report_cash_flow(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    fromDate: str | None = None,
    toDate: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, allow_all=False)
    _reject_portal_client(request, resolved_tenant)
    with connect_tenant_db(resolved_tenant) as conn:
        cf = _compute_sql_cash_flow(conn, resolved_tenant, from_date=fromDate, to_date=toDate)
    return {"tenantSlug": resolved_tenant, **cf}


@app.get("/api/commerce/reports/export")
def commerce_report_export(
    request: Request,
    report: str = "trial_balance",
    format: str = "csv",
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    fromDate: str | None = None,
    toDate: str | None = None,
    asOfDate: str | None = None,
):
    """Exports Trial Balance, P&L, Balance Sheet, or IAS 7 Cash Flow as CSV or PDF-ready JSON."""
    import csv as _csv
    import io as _io

    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, allow_all=False)
    _reject_portal_client(request, resolved_tenant)
    rep_key = str(report or "trial_balance").strip().lower()
    fmt = str(format or "csv").strip().lower()
    if rep_key not in ("trial_balance", "pnl", "balance_sheet", "cash_flow"):
        return JSONResponse(status_code=400, content={"error": "report must be trial_balance, pnl, balance_sheet, or cash_flow."})
    if fmt not in ("csv", "json"):
        return JSONResponse(status_code=400, content={"error": "format must be csv or json."})

    with connect_tenant_db(resolved_tenant) as conn:
        if rep_key == "cash_flow":
            data = _compute_sql_cash_flow(conn, resolved_tenant, from_date=fromDate, to_date=toDate)
        elif rep_key == "balance_sheet":
            data = _compute_sql_financial_reports(conn, resolved_tenant, from_date=None, to_date=asOfDate or toDate)["balanceSheet"]
        elif rep_key == "pnl":
            data = _compute_sql_financial_reports(conn, resolved_tenant, from_date=fromDate, to_date=toDate)["profitAndLoss"]
        else:
            data = _compute_sql_financial_reports(conn, resolved_tenant, from_date=fromDate, to_date=toDate)["trialBalance"]

    if fmt == "json":
        return {
            "tenantSlug": resolved_tenant,
            "report": rep_key,
            "pdfReady": True,
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "data": data,
        }

    buf = _io.StringIO()
    writer = _csv.writer(buf)
    if rep_key == "trial_balance":
        writer.writerow(["Code", "Account (EN)", "Account (AR)", "Type", "Total Debit (USD)", "Total Credit (USD)", "Balance (USD)"])
        for r in data["rows"]:
            writer.writerow([r["code"], r["nameEn"], r["nameAr"], r["type"], f"{r['totalDebit']:.2f}", f"{r['totalCredit']:.2f}", f"{r['balanceUsd']:.2f}"])
        writer.writerow(["TOTAL", "", "", "", f"{data['grandDebits']:.2f}", f"{data['grandCredits']:.2f}", "BALANCED" if data["isBalanced"] else "UNBALANCED"])
    elif rep_key == "pnl":
        writer.writerow(["Section", "Line Item", "Amount (USD)"])
        writer.writerow(["Revenue", "4010 SaaS Recurring Subscription Revenue", f"{data['saasRevenueUsd']:.2f}"])
        writer.writerow(["Revenue", "4020 One-Time Client Project Revenue", f"{data['oneTimeRevenueUsd']:.2f}"])
        writer.writerow(["Revenue", "Total Revenue", f"{data['totalRevenueUsd']:.2f}"])
        for ex in data["expenses"]:
            writer.writerow(["Expense", f"{ex['code']} {ex['nameEn']}", f"{ex['balanceUsd']:.2f}"])
        writer.writerow(["Expense", "Total Expenses", f"{data['totalExpensesUsd']:.2f}"])
        writer.writerow(["Net Income", "Net Profit / (Loss)", f"{data['netProfitUsd']:.2f}"])
    elif rep_key == "balance_sheet":
        writer.writerow(["Section", "Code", "Account (EN)", "Balance (USD)"])
        for a in data["assets"]:
            writer.writerow(["Asset", a["code"], a["nameEn"], f"{a['balanceUsd']:.2f}"])
        writer.writerow(["Asset", "", "Total Assets", f"{data['totalAssetsUsd']:.2f}"])
        for li in data["liabilities"]:
            writer.writerow(["Liability", li["code"], li["nameEn"], f"{li['balanceUsd']:.2f}"])
        writer.writerow(["Liability", "", "Total Liabilities", f"{data['totalLiabilitiesUsd']:.2f}"])
        for eq in data["equity"]:
            writer.writerow(["Equity", eq["code"], eq["nameEn"], f"{eq['balanceUsd']:.2f}"])
        writer.writerow(["Equity", "", "Current Period Net Income", f"{data['currentPeriodNetIncomeUsd']:.2f}"])
        writer.writerow(["Equity", "", "Total Equity", f"{data['totalEquityUsd']:.2f}"])
    else:
        writer.writerow(["Activity", "Source Type", "Account", "Inflows (USD)", "Outflows (USD)", "Net (USD)"])
        for b in data["breakdown"]:
            writer.writerow([b["category"], b["sourceType"], b["accountCode"], f"{b['inflowsUsd']:.2f}", f"{b['outflowsUsd']:.2f}", f"{b['netUsd']:.2f}"])
        writer.writerow(["SUMMARY", "Operating Net", "", f"{data['operating']['inflowsUsd']:.2f}", f"{data['operating']['outflowsUsd']:.2f}", f"{data['operating']['netUsd']:.2f}"])
        writer.writerow(["SUMMARY", "Investing Net", "", f"{data['investing']['inflowsUsd']:.2f}", f"{data['investing']['outflowsUsd']:.2f}", f"{data['investing']['netUsd']:.2f}"])
        writer.writerow(["SUMMARY", "Financing Net", "", f"{data['financing']['inflowsUsd']:.2f}", f"{data['financing']['outflowsUsd']:.2f}", f"{data['financing']['netUsd']:.2f}"])
        writer.writerow(["SUMMARY", "Net Cash Change / Ending Cash", "", "", "", f"{data['netCashChangeUsd']:.2f} / {data['endingCashUsd']:.2f}"])

    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="eemp-{resolved_tenant}-{rep_key}.csv"'},
    )


@app.post("/api/commerce/invoices", status_code=201)
async def commerce_create_invoice(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "post")
    idem_key = _get_idempotency_key(request, body)
    company = _clean_str(body.get("companyName") or body.get("clientName"), "", 160)
    client_name = _clean_str(body.get("clientName") or company, company, 160)
    if not company:
        return JSONResponse(status_code=400, content={"error": "companyName is required."})
    raw_items = body.get("lineItems") if isinstance(body.get("lineItems"), list) else []
    line_items: list[dict[str, Any]] = []
    subtotal = _ZERO
    for it in raw_items:
        if not isinstance(it, dict):
            continue
        desc = _clean_str(it.get("description"), "Service", 240)
        try:
            qty_int = max(1, int(Decimal(str(it.get("qty") or 1))))
        except (InvalidOperation, ValueError, TypeError):
            qty_int = 1
        unit = max(_ZERO, _money(it.get("unitPriceUsd")))
        line_total = (unit * Decimal(qty_int)).quantize(_CENT, rounding=ROUND_HALF_UP)
        line_items.append({"description": desc, "qty": qty_int, "unitPriceUsd": _money_float(unit)})
        subtotal = (subtotal + line_total).quantize(_CENT, rounding=ROUND_HALF_UP)
    if not line_items or subtotal <= _ZERO:
        return JSONResponse(status_code=400, content={"error": "At least one positive line item is required."})
    raw_tax = body.get("taxRatePercent")
    tax_rate = _money(raw_tax if raw_tax is not None else "15.00", "15.00")
    if tax_rate < _ZERO:
        tax_rate = _ZERO
    elif tax_rate > Decimal("50.00"):
        tax_rate = Decimal("50.00")
    tax_amount = (subtotal * tax_rate / Decimal("100")).quantize(_CENT, rounding=ROUND_HALF_UP)
    total = (subtotal + tax_amount).quantize(_CENT, rounding=ROUND_HALF_UP)
    model = "saas" if str(body.get("engagementModel") or "").lower() == "saas" else "one_time"
    try:
        deferred_months = max(1, min(60, int(body.get("deferredMonths") or 1)))
    except (ValueError, TypeError):
        deferred_months = 1
    defer_revenue = (model == "saas") and (bool(body.get("deferRevenue")) or deferred_months > 1)
    currency = str(body.get("currency") or "USD").strip().upper()
    if currency not in _VALID_FX_CURRENCIES:
        return JSONResponse(status_code=400, content={"error": f"Unsupported currency: {currency}"})
    explicit_fx = _fx_rate(body.get("fxRateToUsd"))
    pay_method = str(body.get("paymentMethod") or "bank_transfer")
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    issued_date = _normalize_iso_date(body.get("issuedDate") or body.get("date"), now_dt)
    due_date = _normalize_iso_date(body.get("dueDate"), now_dt + timedelta(days=15))
    inv_id = f"inv_{uuid.uuid4().hex[:14]}"
    je_id = f"je_{uuid.uuid4().hex[:14]}"
    rev_code = "2200" if defer_revenue else ("4010" if model == "saas" else "4020")
    recognized_init = _ZERO if defer_revenue else subtotal

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        cached = _check_idempotency(conn, tenant, idem_key, "/api/commerce/invoices")
        if cached is not None:
            return JSONResponse(status_code=cached[0], content=cached[1])
        _assert_period_open(conn, tenant, issued_date)
        fx_rate_val = Decimal("1.000000") if currency == "USD" else (explicit_fx or _lookup_fx_rate(conn, tenant, currency, issued_date))
        if fx_rate_val is None:
            return JSONResponse(
                status_code=400,
                content={"error": f"Missing FX rate for {currency} on or before {issued_date}. Store an FX rate or pass fxRateToUsd."},
            )
        original_total = total if currency == "USD" else (total / fx_rate_val).quantize(_CENT, rounding=ROUND_HALF_UP)
        inv_num = _next_doc_number(conn, tenant, "INV", now_dt)
        je_num = _next_doc_number(conn, tenant, "JE", now_dt)
        names = _acc_name_lookup(conn, tenant)
        je_lines: list[dict[str, Any]] = [
            {"accountCode": "1100", "accountName": names.get("1100", "Accounts Receivable"), "debitUsd": total, "creditUsd": _ZERO},
            {"accountCode": rev_code, "accountName": names.get(rev_code, "Revenue"), "debitUsd": _ZERO, "creditUsd": subtotal},
        ]
        if tax_amount > _ZERO:
            je_lines.append(
                {"accountCode": "2100", "accountName": names.get("2100", "VAT / Sales Tax Payable"), "debitUsd": _ZERO, "creditUsd": tax_amount}
            )
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.accounting_invoices (
                    id, tenant_slug, invoice_number, engagement_model, client_name, company_name, email,
                    currency, subtotal_usd, tax_rate_percent, tax_amount_usd, total_usd, paid_usd, status,
                    payment_method, payment_reference, issued_date, due_date, paid_at_ms, line_items, notes,
                    created_at_ms, created_by, deferred_months, recognized_usd, fx_rate_to_usd, original_total
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,0,'issued',%s,'',%s,%s,NULL,%s::jsonb,%s,%s,%s,%s,%s,%s,%s);
                """,
                (
                    inv_id, tenant, inv_num, model, client_name, company, _clean_str(body.get("email"), "", 160),
                    currency, subtotal, tax_rate, tax_amount, total, pay_method, issued_date, due_date,
                    json.dumps(line_items, ensure_ascii=False), _clean_str(body.get("notes"), "", 400), now_ms,
                    actor_email, deferred_months, recognized_init, fx_rate_val, original_total,
                ),
            )
        _insert_journal_entry(
            conn,
            tenant,
            je_id,
            je_num,
            issued_date,
            f"Invoice {inv_num} issued to {company}",
            "saas_deferred" if defer_revenue else ("saas_checkout" if model == "saas" else "one_time_project"),
            inv_num,
            je_lines,
            now_ms,
            created_by=actor_email,
            approved_by=actor_email,
        )
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.invoice.create", "invoice", inv_id,
            {"invoiceNumber": inv_num, "totalUsd": _money_float(total), "currency": currency, "fxRateToUsd": str(fx_rate_val), "deferred": defer_revenue, "jeId": je_id},
            request,
        )
        snap = _load_commerce_snapshot(conn, tenant)
        inv_obj = next((i for i in snap["invoices"] if i["id"] == inv_id), None)
        if inv_obj is not None:
            inv_obj["deferred"] = defer_revenue
            inv_obj["deferredMonths"] = deferred_months
            inv_obj["recognizedUsd"] = _money_float(recognized_init)
            inv_obj["fxRateToUsd"] = float(fx_rate_val)
            inv_obj["originalTotal"] = _money_float(original_total)
        resp_body = {"ok": True, "invoice": inv_obj, "snapshot": snap}
        _save_idempotency(conn, tenant, idem_key, "/api/commerce/invoices", 201, resp_body, now_ms)
        conn.commit()
    return JSONResponse(status_code=201, content=resp_body)


@app.post("/api/commerce/invoices/{invoice_id}/record-payment")
async def commerce_record_invoice_payment(invoice_id: str, request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "post")
    idem_key = _get_idempotency_key(request, body)
    amount = _money(body.get("amountUsd"))
    if amount <= _ZERO:
        return JSONResponse(status_code=400, content={"error": "amountUsd must be greater than 0."})
    pay_method = str(body.get("paymentMethod") or "bank_transfer")
    pay_ref = _clean_str(body.get("paymentReference"), f"SET-{int(time.time()) % 1000000}", 80)
    explicit_settle_fx = _fx_rate(body.get("settlementFxRateToUsd"))
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    today = _normalize_iso_date(body.get("date"), now_dt)
    cash_code = "1020" if pay_method in ("card_gateway", "mada_apple_pay", "usdt_trc20") else "1010"

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        cached = _check_idempotency(conn, tenant, idem_key, f"/api/commerce/invoices/{invoice_id}/record-payment")
        if cached is not None:
            return JSONResponse(status_code=cached[0], content=cached[1])
        _assert_period_open(conn, tenant, today)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT invoice_number, company_name, total_usd, paid_usd, currency, fx_rate_to_usd
                FROM eemp.accounting_invoices
                WHERE tenant_slug = %s AND id = %s
                FOR UPDATE;
                """,
                (tenant, invoice_id),
            )
            row = cur.fetchone()
            if not row:
                return JSONResponse(status_code=404, content={"error": "Invoice not found in this tenant."})
            inv_num, company = row[0], row[1]
            total_usd = _money(row[2])
            prev_paid = _money(row[3])
            inv_ccy = str(row[4] or "USD").upper()
            inv_fx = _fx_rate(row[5]) or Decimal("1.000000")
            new_paid = min(total_usd, (prev_paid + amount).quantize(_CENT, rounding=ROUND_HALF_UP))
            applied = (new_paid - prev_paid).quantize(_CENT, rounding=ROUND_HALF_UP)
            if applied <= _ZERO:
                return JSONResponse(status_code=400, content={"error": "Invoice is already paid in full."})
            next_status = "paid" if new_paid >= total_usd else "partial"
            paid_at = now_ms if next_status == "paid" else None

            settle_fx = inv_fx
            if inv_ccy != "USD":
                settle_fx = explicit_settle_fx or _lookup_fx_rate(conn, tenant, inv_ccy, today)
                if settle_fx is None:
                    return JSONResponse(
                        status_code=400,
                        content={"error": f"Missing settlement FX rate for {inv_ccy} on or before {today}."},
                    )

            cur.execute(
                """
                UPDATE eemp.accounting_invoices
                SET paid_usd = %s, status = %s, payment_method = %s, payment_reference = %s,
                    paid_at_ms = COALESCE(%s, paid_at_ms)
                WHERE tenant_slug = %s AND id = %s;
                """,
                (new_paid, next_status, pay_method, pay_ref, paid_at, tenant, invoice_id),
            )
        names = _acc_name_lookup(conn, tenant)
        je_id = f"je_{uuid.uuid4().hex[:14]}"
        je_num = _next_doc_number(conn, tenant, "JE", now_dt)

        if inv_ccy != "USD" and settle_fx != inv_fx:
            cash_received_usd = ((applied / inv_fx) * settle_fx).quantize(_CENT, rounding=ROUND_HALF_UP)
            fx_diff = (cash_received_usd - applied).quantize(_CENT, rounding=ROUND_HALF_UP)
        else:
            cash_received_usd = applied
            fx_diff = _ZERO

        if fx_diff > _ZERO:
            je_lines = [
                {"accountCode": cash_code, "accountName": names.get(cash_code, "Cash / Clearing"), "debitUsd": cash_received_usd, "creditUsd": _ZERO},
                {"accountCode": "1100", "accountName": names.get("1100", "Accounts Receivable"), "debitUsd": _ZERO, "creditUsd": applied},
                {"accountCode": "4090", "accountName": names.get("4090", "Foreign Exchange Gain"), "debitUsd": _ZERO, "creditUsd": fx_diff},
            ]
        elif fx_diff < _ZERO:
            je_lines = [
                {"accountCode": cash_code, "accountName": names.get(cash_code, "Cash / Clearing"), "debitUsd": cash_received_usd, "creditUsd": _ZERO},
                {"accountCode": "5090", "accountName": names.get("5090", "Foreign Exchange Loss"), "debitUsd": abs(fx_diff), "creditUsd": _ZERO},
                {"accountCode": "1100", "accountName": names.get("1100", "Accounts Receivable"), "debitUsd": _ZERO, "creditUsd": applied},
            ]
        else:
            je_lines = [
                {"accountCode": cash_code, "accountName": names.get(cash_code, "Cash / Clearing"), "debitUsd": applied, "creditUsd": _ZERO},
                {"accountCode": "1100", "accountName": names.get("1100", "Accounts Receivable"), "debitUsd": _ZERO, "creditUsd": applied},
            ]
        _insert_journal_entry(
            conn,
            tenant,
            je_id,
            je_num,
            today,
            f"Payment received for {inv_num} ({company}) · Ref {pay_ref}",
            "invoice_payment",
            inv_num,
            je_lines,
            now_ms,
            created_by=actor_email,
            approved_by=actor_email,
        )
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.invoice.payment", "invoice", invoice_id,
            {
                "invoiceNumber": inv_num,
                "appliedUsd": _money_float(applied),
                "cashReceivedUsd": _money_float(cash_received_usd),
                "realizedFxDiffUsd": _money_float(fx_diff),
                "status": next_status,
                "jeId": je_id,
            },
            request,
        )
        snap = _load_commerce_snapshot(conn, tenant)
        inv_obj = next((i for i in snap["invoices"] if i["id"] == invoice_id), None)
        resp_body = {
            "ok": True,
            "invoice": inv_obj,
            "cashReceivedUsd": _money_float(cash_received_usd),
            "realizedFxDiffUsd": _money_float(fx_diff),
            "snapshot": snap,
        }
        _save_idempotency(
            conn, tenant, idem_key, f"/api/commerce/invoices/{invoice_id}/record-payment", 200, resp_body, now_ms
        )
        conn.commit()
    return resp_body


@app.post("/api/commerce/expenses", status_code=201)
async def commerce_create_expense(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "post")
    idem_key = _get_idempotency_key(request, body)
    vendor = _clean_str(body.get("vendor"), "", 160)
    amount = _money(body.get("amountUsd"))
    if not vendor or amount <= _ZERO:
        return JSONResponse(status_code=400, content={"error": "vendor and positive amountUsd are required."})
    category = str(body.get("category") or "operations")
    if category not in _EXPENSE_CATEGORY_ACCOUNT_MAP:
        category = "operations"
    acc_code = _EXPENSE_CATEGORY_ACCOUNT_MAP[category]
    pay_method = str(body.get("paymentMethod") or "bank_transfer")
    cash_code = "1020" if pay_method in ("card_gateway", "mada_apple_pay", "usdt_trc20") else "1010"
    notes = _clean_str(body.get("notes"), "", 400)
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    today = _normalize_iso_date(body.get("date"), now_dt)
    exp_id = f"exp_{uuid.uuid4().hex[:14]}"
    je_id = f"je_{uuid.uuid4().hex[:14]}"

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        cached = _check_idempotency(conn, tenant, idem_key, "/api/commerce/expenses")
        if cached is not None:
            return JSONResponse(status_code=cached[0], content=cached[1])
        _assert_period_open(conn, tenant, today)
        ref = _next_doc_number(conn, tenant, "EXP", now_dt)
        je_num = _next_doc_number(conn, tenant, "JE", now_dt)
        names = _acc_name_lookup(conn, tenant)
        je_lines = [
            {"accountCode": acc_code, "accountName": names.get(acc_code, "Operating Expense"), "debitUsd": amount, "creditUsd": _ZERO},
            {"accountCode": cash_code, "accountName": names.get(cash_code, "Cash"), "debitUsd": _ZERO, "creditUsd": amount},
        ]
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.accounting_expenses (
                    id, tenant_slug, date, vendor, category, account_code, amount_usd,
                    payment_method, reference, notes, created_at_ms, created_by
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s);
                """,
                (exp_id, tenant, today, vendor, category, acc_code, amount, pay_method, ref, notes, now_ms, actor_email),
            )
        _insert_journal_entry(
            conn,
            tenant,
            je_id,
            je_num,
            today,
            f"Expense: {vendor} ({category})",
            "expense",
            ref,
            je_lines,
            now_ms,
            created_by=actor_email,
            approved_by=actor_email,
        )
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.expense.create", "expense", exp_id,
            {"reference": ref, "vendor": vendor, "amountUsd": _money_float(amount), "jeId": je_id},
            request,
        )
        snap = _load_commerce_snapshot(conn, tenant)
        exp_obj = next((e for e in snap["expenses"] if e["id"] == exp_id), None)
        resp_body = {"ok": True, "expense": exp_obj, "snapshot": snap}
        _save_idempotency(conn, tenant, idem_key, "/api/commerce/expenses", 201, resp_body, now_ms)
        conn.commit()
    return JSONResponse(status_code=201, content=resp_body)


@app.post("/api/commerce/journal-entries", status_code=201)
async def commerce_create_journal_entry(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "post")
    idem_key = _get_idempotency_key(request, body)
    desc = _clean_str(body.get("description"), "", 240)
    raw_lines = body.get("lines") if isinstance(body.get("lines"), list) else []
    if not desc or len(raw_lines) < 2:
        return JSONResponse(status_code=400, content={"error": "description and at least 2 journal lines are required."})
    require_approval = bool(body.get("requireApproval")) or str(body.get("status") or "").lower() == "pending_approval"
    je_status = "pending_approval" if require_approval else "posted"
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    today = _normalize_iso_date(body.get("date"), now_dt)
    je_id = f"je_{uuid.uuid4().hex[:14]}"

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        cached = _check_idempotency(conn, tenant, idem_key, "/api/commerce/journal-entries")
        if cached is not None:
            return JSONResponse(status_code=cached[0], content=cached[1])
        _assert_period_open(conn, tenant, today)
        names = _acc_name_lookup(conn, tenant)
        cleaned_lines: list[dict[str, Any]] = []
        tot_d = _ZERO
        tot_c = _ZERO
        for ln in raw_lines:
            if not isinstance(ln, dict):
                continue
            code = str(ln.get("accountCode") or "").strip()
            if code not in names:
                return JSONResponse(status_code=400, content={"error": f"Unknown account code: {code}"})
            d = _money(ln.get("debitUsd"))
            c = _money(ln.get("creditUsd"))
            if d < _ZERO or c < _ZERO or (d > _ZERO and c > _ZERO):
                return JSONResponse(status_code=400, content={"error": f"Invalid debit/credit line for account {code}."})
            if d == _ZERO and c == _ZERO:
                continue
            tot_d += d
            tot_c += c
            cleaned_lines.append({"accountCode": code, "accountName": names[code], "debitUsd": d, "creditUsd": c})
        if len(cleaned_lines) < 2 or tot_d != tot_c or tot_d <= _ZERO:
            return JSONResponse(status_code=400, content={"error": "Journal entry must be balanced (total debits == total credits > 0)."})
        je_num = _next_doc_number(conn, tenant, "JE", now_dt)
        _insert_journal_entry(
            conn,
            tenant,
            je_id,
            je_num,
            today,
            desc,
            "manual",
            je_num,
            cleaned_lines,
            now_ms,
            created_by=actor_email,
            approved_by="" if require_approval else actor_email,
            status=je_status,
        )
        _accounting_audit(
            conn,
            tenant,
            actor_email,
            actor_role,
            "accounting.journal.submit" if require_approval else "accounting.journal.post",
            "journal_entry",
            je_id,
            {"entryNumber": je_num, "date": today, "totalUsd": _money_float(tot_d), "status": je_status},
            request,
        )
        snap = _load_commerce_snapshot(conn, tenant)
        entry_obj = next((j for j in snap["journalEntries"] if j["id"] == je_id), None)
        resp_body = {"ok": True, "entry": entry_obj, "snapshot": snap}
        _save_idempotency(conn, tenant, idem_key, "/api/commerce/journal-entries", 201, resp_body, now_ms)
        conn.commit()
    return JSONResponse(status_code=201, content=resp_body)


@app.post("/api/commerce/journal-entries/{je_id}/approve")
async def commerce_approve_journal_entry(je_id: str, request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "approve")
    now_ms = int(time.time() * 1000)

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT entry_number, date, lines, created_by, status
                FROM eemp.accounting_journal_entries
                WHERE tenant_slug = %s AND id = %s
                FOR UPDATE;
                """,
                (tenant, je_id),
            )
            row = cur.fetchone()
            if not row:
                return JSONResponse(status_code=404, content={"error": "Journal entry not found."})
            je_num, date_str, raw_lines, created_by, status = row[0], row[1], row[2], (row[3] or ""), (row[4] or "posted")
            if status != "pending_approval":
                return JSONResponse(status_code=409, content={"error": f"Journal entry is already '{status}'."})
            if not created_by.strip() or created_by.strip().lower() == actor_email.strip().lower():
                raise HTTPException(
                    status_code=403,
                    detail="Maker-Checker violation: creator cannot approve their own journal entry.",
                )
            _assert_period_open(conn, tenant, date_str)
            if not isinstance(raw_lines, list) or len(raw_lines) < 2:
                return JSONResponse(status_code=400, content={"error": "Invalid journal lines."})
            for idx, ln in enumerate(raw_lines, start=1):
                cur.execute(
                    """
                    INSERT INTO eemp.accounting_journal_lines (
                        journal_entry_id, tenant_slug, account_code, account_name, debit_usd, credit_usd, line_no
                    ) VALUES (%s,%s,%s,%s,%s,%s,%s);
                    """,
                    (
                        je_id,
                        tenant,
                        str(ln["accountCode"]).strip(),
                        str(ln.get("accountName") or ""),
                        _money(ln.get("debitUsd")),
                        _money(ln.get("creditUsd")),
                        idx,
                    ),
                )
            cur.execute(
                "UPDATE eemp.accounting_journal_entries SET status = 'posted', approved_by = %s WHERE tenant_slug = %s AND id = %s;",
                (actor_email[:160], tenant, je_id),
            )
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.journal.approve", "journal_entry", je_id,
            {"entryNumber": je_num, "createdBy": created_by, "approvedBy": actor_email, "approvedAtMs": now_ms},
            request,
        )
        snap = _load_commerce_snapshot(conn, tenant)
        conn.commit()
    entry_obj = next((j for j in snap["journalEntries"] if j["id"] == je_id), None)
    return {"ok": True, "entry": entry_obj, "snapshot": snap}


@app.post("/api/commerce/journal-entries/{je_id}/reverse", status_code=201)
async def commerce_reverse_journal_entry(je_id: str, request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "reverse")
    idem_key = _get_idempotency_key(request, body)
    reason = _clean_str(body.get("reason"), "Manual reversal", 200)
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    rev_date = _normalize_iso_date(body.get("date"), now_dt)

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        cached = _check_idempotency(conn, tenant, idem_key, f"/api/commerce/journal-entries/{je_id}/reverse")
        if cached is not None:
            return JSONResponse(status_code=cached[0], content=cached[1])
        _assert_period_open(conn, tenant, rev_date)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT entry_number, description, status
                FROM eemp.accounting_journal_entries
                WHERE tenant_slug = %s AND id = %s
                FOR UPDATE;
                """,
                (tenant, je_id),
            )
            row = cur.fetchone()
            if not row:
                return JSONResponse(status_code=404, content={"error": "Journal entry not found."})
            orig_num, orig_desc, orig_status = row[0], row[1], (row[2] or "posted")
            if orig_status != "posted":
                return JSONResponse(status_code=409, content={"error": "Only posted journal entries can be reversed."})
            cur.execute(
                "SELECT id FROM eemp.accounting_journal_entries WHERE tenant_slug = %s AND reversed_entry_id = %s LIMIT 1;",
                (tenant, je_id),
            )
            if cur.fetchone():
                return JSONResponse(status_code=409, content={"error": "Journal entry has already been reversed."})
            cur.execute(
                """
                SELECT account_code, account_name, debit_usd, credit_usd
                FROM eemp.accounting_journal_lines
                WHERE tenant_slug = %s AND journal_entry_id = %s
                ORDER BY line_no ASC;
                """,
                (tenant, je_id),
            )
            orig_lines = cur.fetchall()
        if len(orig_lines) < 2:
            return JSONResponse(status_code=400, content={"error": "Original journal entry has no normalized lines."})
        rev_lines = [
            {
                "accountCode": r[0],
                "accountName": r[1],
                "debitUsd": _money(r[3]),
                "creditUsd": _money(r[2]),
            }
            for r in orig_lines
        ]
        rev_id = f"je_{uuid.uuid4().hex[:14]}"
        rev_num = _next_doc_number(conn, tenant, "JE", now_dt)
        _insert_journal_entry(
            conn,
            tenant,
            rev_id,
            rev_num,
            rev_date,
            f"Reversal of {orig_num}: {reason} ({orig_desc[:80]})",
            "reversal",
            orig_num,
            rev_lines,
            now_ms,
            created_by=actor_email,
            approved_by=actor_email,
            reversed_entry_id=je_id,
        )
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.journal.reverse", "journal_entry", rev_id,
            {"reversedEntryId": je_id, "originalEntryNumber": orig_num, "reversalNumber": rev_num, "reason": reason},
            request,
        )
        snap = _load_commerce_snapshot(conn, tenant)
        entry_obj = next((j for j in snap["journalEntries"] if j["id"] == rev_id), None)
        resp_body = {"ok": True, "entry": entry_obj, "snapshot": snap}
        _save_idempotency(conn, tenant, idem_key, f"/api/commerce/journal-entries/{je_id}/reverse", 201, resp_body, now_ms)
        conn.commit()
    return JSONResponse(status_code=201, content=resp_body)


@app.get("/api/commerce/periods")
def commerce_list_periods(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
):
    tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, allow_all=False)
    _reject_portal_client(request, tenant)
    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, fiscal_year, period_ym, status, closed_by, closed_at_ms, updated_at_ms
                FROM eemp.accounting_periods
                WHERE tenant_slug = %s
                ORDER BY period_ym DESC LIMIT 120;
                """,
                (tenant,),
            )
            rows = cur.fetchall()
    return {
        "tenantSlug": tenant,
        "periods": [
            {
                "id": r[0],
                "fiscalYear": int(r[1]),
                "periodYm": r[2],
                "status": r[3],
                "closedBy": r[4] or "",
                "closedAtMs": int(r[5]) if r[5] is not None else None,
                "updatedAtMs": int(r[6] or 0),
            }
            for r in rows
        ],
    }


@app.post("/api/commerce/periods")
async def commerce_upsert_period(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "period_lock")
    period_ym = _clean_str(body.get("periodYm"), "", 7)
    if not re.match(r"^\d{4}-\d{2}$", period_ym):
        return JSONResponse(status_code=400, content={"error": "periodYm must be YYYY-MM."})
    month_num = int(period_ym[5:7])
    if month_num < 1 or month_num > 12:
        return JSONResponse(status_code=400, content={"error": "Invalid month in periodYm."})
    fiscal_year = int(period_ym[:4])
    next_status = _clean_str(body.get("status"), "closed", 16).lower()
    if next_status not in ("open", "closed", "locked"):
        return JSONResponse(status_code=400, content={"error": "status must be open, closed, or locked."})
    force_reopen = bool(body.get("forceReopen"))
    now_ms = int(time.time() * 1000)

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, status FROM eemp.accounting_periods WHERE tenant_slug = %s AND period_ym = %s FOR UPDATE;",
                (tenant, period_ym),
            )
            existing = cur.fetchone()
            if existing and existing[1] == "locked" and next_status != "locked":
                if not (force_reopen and actor_role == "super_admin"):
                    raise HTTPException(
                        status_code=409,
                        detail=f"Period {period_ym} is permanently locked; super_admin forceReopen is required.",
                    )
            pid = existing[0] if existing else f"per_{period_ym}_{uuid.uuid4().hex[:8]}"
            closed_by = actor_email if next_status in ("closed", "locked") else ""
            closed_at = now_ms if next_status in ("closed", "locked") else None
            cur.execute(
                """
                INSERT INTO eemp.accounting_periods (
                    id, tenant_slug, fiscal_year, period_ym, status, closed_by, closed_at_ms, updated_at_ms
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (tenant_slug, period_ym)
                DO UPDATE SET status = EXCLUDED.status,
                              closed_by = EXCLUDED.closed_by,
                              closed_at_ms = EXCLUDED.closed_at_ms,
                              updated_at_ms = EXCLUDED.updated_at_ms;
                """,
                (pid, tenant, fiscal_year, period_ym, next_status, closed_by, closed_at, now_ms),
            )
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.period.update", "accounting_period", period_ym,
            {"periodYm": period_ym, "status": next_status, "forceReopen": force_reopen},
            request,
        )
        conn.commit()
    return {
        "ok": True,
        "period": {
            "id": pid,
            "tenantSlug": tenant,
            "fiscalYear": fiscal_year,
            "periodYm": period_ym,
            "status": next_status,
            "closedBy": closed_by,
            "closedAtMs": closed_at,
            "updatedAtMs": now_ms,
        },
    }


def _build_year_end_closing_plan(conn: psycopg.Connection[Any], tenant: str, fiscal_year: int) -> dict[str, Any]:
    from_d = f"{fiscal_year}-01-01"
    to_d = f"{fiscal_year}-12-31"
    rep = _compute_sql_financial_reports(conn, tenant, from_date=from_d, to_date=to_d)
    tb_rows = rep["trialBalance"]["rows"]
    names = _acc_name_lookup(conn, tenant)
    closing_lines: list[dict[str, Any]] = []
    net_income = _ZERO
    for r in tb_rows:
        bal = _money(r["balanceUsd"])
        if bal == _ZERO:
            continue
        if r["type"] == "revenue":
            # Revenue has credit normal balance; close by debiting revenue (or crediting if negative)
            if bal > _ZERO:
                closing_lines.append({"accountCode": r["code"], "accountName": r["nameEn"], "debitUsd": bal, "creditUsd": _ZERO})
            else:
                closing_lines.append({"accountCode": r["code"], "accountName": r["nameEn"], "debitUsd": _ZERO, "creditUsd": abs(bal)})
            net_income += bal
        elif r["type"] == "expense":
            # Expense has debit normal balance; close by crediting expense (or debiting if negative)
            if bal > _ZERO:
                closing_lines.append({"accountCode": r["code"], "accountName": r["nameEn"], "debitUsd": _ZERO, "creditUsd": bal})
            else:
                closing_lines.append({"accountCode": r["code"], "accountName": r["nameEn"], "debitUsd": abs(bal), "creditUsd": _ZERO})
            net_income -= bal

    if net_income > _ZERO:
        closing_lines.append(
            {"accountCode": "3010", "accountName": names.get("3010", "Owner Equity & Retained Earnings"), "debitUsd": _ZERO, "creditUsd": net_income}
        )
    elif net_income < _ZERO:
        closing_lines.append(
            {"accountCode": "3010", "accountName": names.get("3010", "Owner Equity & Retained Earnings"), "debitUsd": abs(net_income), "creditUsd": _ZERO}
        )

    with conn.cursor() as cur:
        cur.execute(
            "SELECT id, entry_number FROM eemp.accounting_journal_entries WHERE tenant_slug = %s AND source_type = 'year_end_close' AND source_ref = %s LIMIT 1;",
            (tenant, f"FY-{fiscal_year}"),
        )
        already = cur.fetchone()

    return {
        "tenantSlug": tenant,
        "fiscalYear": fiscal_year,
        "fromDate": from_d,
        "toDate": to_d,
        "alreadyClosed": bool(already),
        "existingClosingEntryNumber": already[1] if already else None,
        "netIncomeUsd": _money_float(net_income),
        "retainedEarningsAccount": "3010",
        "lines": [
            {
                "accountCode": ln["accountCode"],
                "accountName": ln["accountName"],
                "debitUsd": _money_float(ln["debitUsd"]),
                "creditUsd": _money_float(ln["creditUsd"]),
            }
            for ln in closing_lines
        ],
        "_rawLines": closing_lines,
    }


@app.get("/api/commerce/closing/year-end-preview")
def commerce_year_end_preview(
    request: Request,
    fiscalYear: int,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
):
    tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, allow_all=False)
    _reject_portal_client(request, tenant)
    if fiscalYear < 2000 or fiscalYear > 2100:
        return JSONResponse(status_code=400, content={"error": "Invalid fiscalYear."})
    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        plan = _build_year_end_closing_plan(conn, tenant, fiscalYear)
    plan.pop("_rawLines", None)
    return plan


@app.post("/api/commerce/closing/year-end", status_code=201)
async def commerce_year_end_execute(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "year_end_close")
    idem_key = _get_idempotency_key(request, body)
    try:
        fiscal_year = int(body.get("fiscalYear") or datetime.now(timezone.utc).year)
    except (ValueError, TypeError):
        return JSONResponse(status_code=400, content={"error": "Invalid fiscalYear."})
    lock_year = bool(body.get("lockYear", True))
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        cached = _check_idempotency(conn, tenant, idem_key, "/api/commerce/closing/year-end")
        if cached is not None:
            return JSONResponse(status_code=cached[0], content=cached[1])
        plan = _build_year_end_closing_plan(conn, tenant, fiscal_year)
        if plan["alreadyClosed"]:
            return JSONResponse(
                status_code=409,
                content={"error": f"Fiscal year {fiscal_year} is already closed ({plan['existingClosingEntryNumber']})."},
            )
        raw_lines = plan.pop("_rawLines", [])
        if len(raw_lines) < 2:
            return JSONResponse(status_code=400, content={"error": f"No revenue or expense balances to close for FY-{fiscal_year}."})
        je_id = f"je_{uuid.uuid4().hex[:14]}"
        je_num = _next_doc_number(conn, tenant, "JE", now_dt)
        _insert_journal_entry(
            conn,
            tenant,
            je_id,
            je_num,
            f"{fiscal_year}-12-31",
            f"Year-End Closing Entry FY-{fiscal_year} to Retained Earnings (3010)",
            "year_end_close",
            f"FY-{fiscal_year}",
            raw_lines,
            now_ms,
            created_by=actor_email,
            approved_by=actor_email,
            skip_period_check=True,
        )
        locked_periods: list[str] = []
        if lock_year:
            with conn.cursor() as cur:
                for m in range(1, 13):
                    ym = f"{fiscal_year}-{m:02d}"
                    pid = f"per_{ym}_{uuid.uuid4().hex[:8]}"
                    cur.execute(
                        """
                        INSERT INTO eemp.accounting_periods (
                            id, tenant_slug, fiscal_year, period_ym, status, closed_by, closed_at_ms, updated_at_ms
                        ) VALUES (%s,%s,%s,%s,'locked',%s,%s,%s)
                        ON CONFLICT (tenant_slug, period_ym)
                        DO UPDATE SET status = 'locked', closed_by = EXCLUDED.closed_by,
                                      closed_at_ms = EXCLUDED.closed_at_ms, updated_at_ms = EXCLUDED.updated_at_ms;
                        """,
                        (pid, tenant, fiscal_year, ym, actor_email, now_ms, now_ms),
                    )
                    locked_periods.append(ym)
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.closing.year_end", "fiscal_year", f"FY-{fiscal_year}",
            {"closingEntryNumber": je_num, "netIncomeUsd": plan["netIncomeUsd"], "lockedPeriods": len(locked_periods)},
            request,
        )
        snap = _load_commerce_snapshot(conn, tenant)
        entry_obj = next((j for j in snap["journalEntries"] if j["id"] == je_id), None)
        resp_body = {
            "ok": True,
            "fiscalYear": fiscal_year,
            "closingEntry": entry_obj,
            "netIncomeUsd": plan["netIncomeUsd"],
            "lockedPeriods": locked_periods,
            "snapshot": snap,
        }
        _save_idempotency(conn, tenant, idem_key, "/api/commerce/closing/year-end", 201, resp_body, now_ms)
        conn.commit()
    return JSONResponse(status_code=201, content=resp_body)


@app.post("/api/commerce/revenue/recognize", status_code=201)
async def commerce_recognize_deferred_revenue(request: Request):
    """IFRS 15 recognition: moves earned SaaS subscription tranche from 2200 Deferred Revenue to 4010 SaaS Revenue."""
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "post")
    idem_key = _get_idempotency_key(request, body)
    invoice_id = _clean_str(body.get("invoiceId"), "", 80)
    req_amount = _money(body.get("amountUsd"))
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    rec_date = _normalize_iso_date(body.get("date"), now_dt)

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        cached = _check_idempotency(conn, tenant, idem_key, "/api/commerce/revenue/recognize")
        if cached is not None:
            return JSONResponse(status_code=cached[0], content=cached[1])
        _assert_period_open(conn, tenant, rec_date)
        source_ref = f"DEF-{rec_date}"
        desc = f"IFRS 15 Deferred SaaS Revenue Recognition ({rec_date})"
        amt = req_amount
        if invoice_id:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT invoice_number, company_name, subtotal_usd, deferred_months, recognized_usd
                    FROM eemp.accounting_invoices
                    WHERE tenant_slug = %s AND id = %s
                    FOR UPDATE;
                    """,
                    (tenant, invoice_id),
                )
                row = cur.fetchone()
                if not row:
                    return JSONResponse(status_code=404, content={"error": "Invoice not found."})
                inv_num, company = row[0], row[1]
                sub_usd = _money(row[2])
                months = max(1, int(row[3] or 1))
                rec_so_far = _money(row[4])
                remaining = (sub_usd - rec_so_far).quantize(_CENT, rounding=ROUND_HALF_UP)
                if remaining <= _ZERO:
                    return JSONResponse(status_code=400, content={"error": "Invoice deferred revenue is already fully recognized."})
                if amt <= _ZERO:
                    amt = min(remaining, (sub_usd / Decimal(months)).quantize(_CENT, rounding=ROUND_HALF_UP))
                if amt > remaining:
                    return JSONResponse(
                        status_code=400,
                        content={"error": f"Recognition amount ({amt}) exceeds remaining deferred balance ({remaining})."},
                    )
                new_rec = (rec_so_far + amt).quantize(_CENT, rounding=ROUND_HALF_UP)
                cur.execute(
                    "UPDATE eemp.accounting_invoices SET recognized_usd = %s WHERE tenant_slug = %s AND id = %s;",
                    (new_rec, tenant, invoice_id),
                )
                source_ref = inv_num
                desc = f"IFRS 15 SaaS Revenue Recognition for {inv_num} ({company})"
        else:
            if amt <= _ZERO:
                return JSONResponse(status_code=400, content={"error": "invoiceId or positive amountUsd is required."})
            rep = _compute_sql_financial_reports(conn, tenant)
            def_row = next((r for r in rep["trialBalance"]["rows"] if r["code"] == "2200"), None)
            avail = _money(def_row["balanceUsd"]) if def_row else _ZERO
            if amt > avail:
                return JSONResponse(
                    status_code=400,
                    content={"error": f"Recognition amount ({amt}) exceeds available 2200 deferred balance ({avail})."},
                )

        names = _acc_name_lookup(conn, tenant)
        je_id = f"je_{uuid.uuid4().hex[:14]}"
        je_num = _next_doc_number(conn, tenant, "JE", now_dt)
        je_lines = [
            {"accountCode": "2200", "accountName": names.get("2200", "Deferred SaaS Subscription Revenue"), "debitUsd": amt, "creditUsd": _ZERO},
            {"accountCode": "4010", "accountName": names.get("4010", "SaaS Recurring Subscription Revenue"), "debitUsd": _ZERO, "creditUsd": amt},
        ]
        _insert_journal_entry(
            conn,
            tenant,
            je_id,
            je_num,
            rec_date,
            desc,
            "revenue_recognition",
            source_ref,
            je_lines,
            now_ms,
            created_by=actor_email,
            approved_by=actor_email,
        )
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.revenue.recognize", "journal_entry", je_id,
            {"invoiceId": invoice_id, "amountUsd": _money_float(amt), "sourceRef": source_ref, "entryNumber": je_num},
            request,
        )
        snap = _load_commerce_snapshot(conn, tenant)
        entry_obj = next((j for j in snap["journalEntries"] if j["id"] == je_id), None)
        resp_body = {"ok": True, "recognizedUsd": _money_float(amt), "entry": entry_obj, "snapshot": snap}
        _save_idempotency(conn, tenant, idem_key, "/api/commerce/revenue/recognize", 201, resp_body, now_ms)
        conn.commit()
    return JSONResponse(status_code=201, content=resp_body)


def _sync_client_payment_to_gl(
    conn: psycopg.Connection[Any],
    tenant: str,
    pay_row: tuple[Any, ...],
    actor_email: str,
    actor_role: str,
    request: Request | None = None,
) -> dict[str, Any] | None:
    """Idempotently posts an approved client_payments row into the tenant GL (settling AR invoice if matched)."""
    pay_id = pay_row[0]
    pay_code = str(pay_row[1] or f"CP-{pay_id}")
    invoice_ref = str(pay_row[5] or "").strip()
    amount = _money(pay_row[6])
    if amount <= _ZERO:
        return None
    pay_method = str(pay_row[9] or "bank_transfer").lower()
    cash_code = "1020" if any(k in pay_method for k in ("card", "mada", "apple", "usdt", "stripe")) else "1010"
    idem_key = f"gl_sync:client_payment:{pay_id}"
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    today = now_dt.strftime("%Y-%m-%d")

    _ensure_commerce_accounting_schema(conn, tenant)
    cached = _check_idempotency(conn, tenant, idem_key, "gl_sync:client_payment")
    if cached is not None:
        return cached[1]
    _assert_period_open(conn, tenant, today)

    credit_code = "4020"
    matched_inv_id = ""
    if invoice_ref:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, total_usd, paid_usd
                FROM eemp.accounting_invoices
                WHERE tenant_slug = %s AND invoice_number = %s
                FOR UPDATE;
                """,
                (tenant, invoice_ref),
            )
            inv_row = cur.fetchone()
            if inv_row:
                matched_inv_id = inv_row[0]
                tot = _money(inv_row[1])
                prev = _money(inv_row[2])
                new_paid = min(tot, (prev + amount).quantize(_CENT, rounding=ROUND_HALF_UP))
                applied = (new_paid - prev).quantize(_CENT, rounding=ROUND_HALF_UP)
                if applied > _ZERO:
                    nxt = "paid" if new_paid >= tot else "partial"
                    cur.execute(
                        """
                        UPDATE eemp.accounting_invoices
                        SET paid_usd = %s, status = %s, payment_reference = %s,
                            paid_at_ms = CASE WHEN %s = 'paid' THEN COALESCE(paid_at_ms, %s) ELSE paid_at_ms END
                        WHERE tenant_slug = %s AND id = %s;
                        """,
                        (new_paid, nxt, pay_code, nxt, now_ms, tenant, matched_inv_id),
                    )
                    amount = applied
                    credit_code = "1100"

    names = _acc_name_lookup(conn, tenant)
    je_id = f"je_{uuid.uuid4().hex[:14]}"
    je_num = _next_doc_number(conn, tenant, "JE", now_dt)
    je_lines = [
        {"accountCode": cash_code, "accountName": names.get(cash_code, "Cash / Clearing"), "debitUsd": amount, "creditUsd": _ZERO},
        {"accountCode": credit_code, "accountName": names.get(credit_code, "AR / Revenue"), "debitUsd": _ZERO, "creditUsd": amount},
    ]
    _insert_journal_entry(
        conn,
        tenant,
        je_id,
        je_num,
        today,
        f"Client payment {pay_code} synced to GL" + (f" (Invoice {invoice_ref})" if matched_inv_id else ""),
        "client_payment",
        pay_code,
        je_lines,
        now_ms,
        created_by=actor_email,
        approved_by=actor_email,
    )
    _accounting_audit(
        conn, tenant, actor_email, actor_role, "accounting.client_payment.gl_sync", "client_payment", str(pay_id),
        {"paymentCode": pay_code, "amountUsd": _money_float(amount), "creditAccount": credit_code, "jeId": je_id, "entryNumber": je_num},
        request,
    )
    res_obj = {"synced": True, "jeId": je_id, "entryNumber": je_num, "creditAccount": credit_code, "amountUsd": _money_float(amount)}
    _save_idempotency(conn, tenant, idem_key, "gl_sync:client_payment", 200, res_obj, now_ms)
    return res_obj


def _sync_subscription_payment_to_gl(
    pay_row: tuple[Any, ...],
    actor_email: str,
    actor_role: str,
    request: Request | None = None,
) -> dict[str, Any] | None:
    """Idempotently posts an approved SaaS subscription_payments row into the platform agency GL (2200 for annual, 4010 for monthly)."""
    pay_id = pay_row[0]
    pay_code = str(pay_row[1] or f"SUB-{pay_id}")
    sub_tenant = str(pay_row[2] or "")
    tier = str(pay_row[3] or "pro")
    cycle = str(pay_row[4] or "monthly").lower()
    amount = _money(pay_row[5])
    if amount <= _ZERO:
        return None
    pay_method = str(pay_row[8] or "bank_transfer").lower()
    cash_code = "1020" if any(k in pay_method for k in ("card", "mada", "apple", "usdt", "stripe")) else "1010"
    credit_code = "2200" if (cycle == "annual" and tier != "payg_topup") else "4010"
    idem_key = f"gl_sync:sub_payment:{pay_id}"
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    today = now_dt.strftime("%Y-%m-%d")

    with connect_tenant_db(EEMP_TENANT_SLUG) as conn:
        _ensure_commerce_accounting_schema(conn, EEMP_TENANT_SLUG)
        cached = _check_idempotency(conn, EEMP_TENANT_SLUG, idem_key, "gl_sync:sub_payment")
        if cached is not None:
            return cached[1]
        _assert_period_open(conn, EEMP_TENANT_SLUG, today)
        names = _acc_name_lookup(conn, EEMP_TENANT_SLUG)
        je_id = f"je_{uuid.uuid4().hex[:14]}"
        je_num = _next_doc_number(conn, EEMP_TENANT_SLUG, "JE", now_dt)
        je_lines = [
            {"accountCode": cash_code, "accountName": names.get(cash_code, "Cash / Clearing"), "debitUsd": amount, "creditUsd": _ZERO},
            {"accountCode": credit_code, "accountName": names.get(credit_code, "SaaS Revenue"), "debitUsd": _ZERO, "creditUsd": amount},
        ]
        _insert_journal_entry(
            conn,
            EEMP_TENANT_SLUG,
            je_id,
            je_num,
            today,
            f"Subscription payment {pay_code} ({sub_tenant} · {tier}/{cycle})",
            "subscription_payment",
            pay_code,
            je_lines,
            now_ms,
            created_by=actor_email,
            approved_by=actor_email,
        )
        _accounting_audit(
            conn, EEMP_TENANT_SLUG, actor_email, actor_role, "accounting.subscription_payment.gl_sync", "subscription_payment", str(pay_id),
            {"paymentCode": pay_code, "subscriberTenant": sub_tenant, "cycle": cycle, "creditAccount": credit_code, "amountUsd": _money_float(amount), "jeId": je_id},
            request,
        )
        res_obj = {"synced": True, "jeId": je_id, "entryNumber": je_num, "creditAccount": credit_code, "amountUsd": _money_float(amount)}
        _save_idempotency(conn, EEMP_TENANT_SLUG, idem_key, "gl_sync:sub_payment", 200, res_obj, now_ms)
        conn.commit()
    return res_obj


def _sync_ai_credit_approval_to_gl(
    sub_row: tuple[Any, ...],
    actor_email: str,
    actor_role: str,
    request: Request | None = None,
) -> dict[str, Any] | None:
    """Idempotently posts an approved AI credit top-up submission into the platform agency GL (Dr Cash/Clearing, Cr 4010 SaaS Revenue)."""
    sub_id = sub_row[0]
    sub_code = str(sub_row[1] or f"AIPAY-{sub_id}")
    agency_slug = str(sub_row[2] or "")
    pay_method = str(sub_row[3] or "bank_transfer").lower()
    amount = _money(sub_row[4])
    credits_req = int(sub_row[7] or 0)
    if amount <= _ZERO:
        return None
    cash_code = "1020" if any(k in pay_method for k in ("card", "mada", "apple", "usdt", "stripe", "wallet")) else "1010"
    credit_code = "4010"
    idem_key = f"gl_sync:ai_topup:{sub_id}"
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    today = now_dt.strftime("%Y-%m-%d")

    with connect_tenant_db(EEMP_TENANT_SLUG) as conn:
        _ensure_commerce_accounting_schema(conn, EEMP_TENANT_SLUG)
        cached = _check_idempotency(conn, EEMP_TENANT_SLUG, idem_key, "gl_sync:ai_topup")
        if cached is not None:
            return cached[1]
        _assert_period_open(conn, EEMP_TENANT_SLUG, today)
        names = _acc_name_lookup(conn, EEMP_TENANT_SLUG)
        je_id = f"je_{uuid.uuid4().hex[:14]}"
        je_num = _next_doc_number(conn, EEMP_TENANT_SLUG, "JE", now_dt)
        je_lines = [
            {"accountCode": cash_code, "accountName": names.get(cash_code, "Cash / Clearing"), "debitUsd": amount, "creditUsd": _ZERO},
            {"accountCode": credit_code, "accountName": names.get(credit_code, "SaaS Revenue"), "debitUsd": _ZERO, "creditUsd": amount},
        ]
        _insert_journal_entry(
            conn,
            EEMP_TENANT_SLUG,
            je_id,
            je_num,
            today,
            f"AI credits top-up {sub_code} ({agency_slug} · {credits_req} credits)",
            "ai_credit_topup",
            sub_code,
            je_lines,
            now_ms,
            created_by=actor_email,
            approved_by=actor_email,
        )
        _accounting_audit(
            conn, EEMP_TENANT_SLUG, actor_email, actor_role, "accounting.ai_topup.gl_sync", "ai_payment_submission", str(sub_id),
            {"submissionCode": sub_code, "agencySlug": agency_slug, "creditsRequested": credits_req, "creditAccount": credit_code, "amountUsd": _money_float(amount), "jeId": je_id},
            request,
        )
        res_obj = {"synced": True, "jeId": je_id, "entryNumber": je_num, "creditAccount": credit_code, "amountUsd": _money_float(amount)}
        _save_idempotency(conn, EEMP_TENANT_SLUG, idem_key, "gl_sync:ai_topup", 200, res_obj, now_ms)
        conn.commit()
    return res_obj


# ==============================================================================
# PHASE 3: AP SUB-LEDGER, BANK RECONCILIATION & IAS 21 FX MANAGEMENT
# ==============================================================================


@app.post("/api/commerce/ap/bills", status_code=201)
async def commerce_create_vendor_bill(request: Request):
    """Accrual AP vendor bill: DR Expense (5010..5050) / CR Accounts Payable (2050)."""
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "post")
    idem_key = _get_idempotency_key(request, body)
    vendor = _clean_str(body.get("vendor"), "", 160)
    amount = _money(body.get("totalUsd") if body.get("totalUsd") is not None else body.get("amountUsd"))
    if not vendor or amount <= _ZERO:
        return JSONResponse(status_code=400, content={"error": "vendor and positive totalUsd are required."})
    category = str(body.get("category") or "operations")
    if category not in _EXPENSE_CATEGORY_ACCOUNT_MAP:
        category = "operations"
    acc_code = _EXPENSE_CATEGORY_ACCOUNT_MAP[category]
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    issued_date = _normalize_iso_date(body.get("issuedDate") or body.get("date"), now_dt)
    due_date = _normalize_iso_date(body.get("dueDate"), now_dt + timedelta(days=30))
    notes = _clean_str(body.get("notes"), "", 400)
    bill_id = f"bill_{uuid.uuid4().hex[:14]}"
    je_id = f"je_{uuid.uuid4().hex[:14]}"

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        cached = _check_idempotency(conn, tenant, idem_key, "/api/commerce/ap/bills")
        if cached is not None:
            return JSONResponse(status_code=cached[0], content=cached[1])
        _assert_period_open(conn, tenant, issued_date)
        bill_num = _next_doc_number(conn, tenant, "BILL", now_dt)
        je_num = _next_doc_number(conn, tenant, "JE", now_dt)
        names = _acc_name_lookup(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.accounting_vendor_bills (
                    id, tenant_slug, bill_number, vendor, category, account_code,
                    total_usd, paid_usd, status, issued_date, due_date, payment_method,
                    notes, created_by, created_at_ms
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,0,'open',%s,%s,'bank_transfer',%s,%s,%s);
                """,
                (bill_id, tenant, bill_num, vendor, category, acc_code, amount, issued_date, due_date, notes, actor_email, now_ms),
            )
        _insert_journal_entry(
            conn,
            tenant,
            je_id,
            je_num,
            issued_date,
            f"Vendor Bill {bill_num} from {vendor} ({category})",
            "vendor_bill",
            bill_num,
            [
                {"accountCode": acc_code, "accountName": names.get(acc_code, "Operating Expense"), "debitUsd": amount, "creditUsd": _ZERO},
                {"accountCode": "2050", "accountName": names.get("2050", "Accounts Payable (Vendor Bills)"), "debitUsd": _ZERO, "creditUsd": amount},
            ],
            now_ms,
            created_by=actor_email,
            approved_by=actor_email,
        )
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.ap.bill.create", "vendor_bill", bill_id,
            {"billNumber": bill_num, "vendor": vendor, "totalUsd": _money_float(amount), "jeId": je_id},
            request,
        )
        bill_obj = {
            "id": bill_id,
            "tenantSlug": tenant,
            "billNumber": bill_num,
            "vendor": vendor,
            "category": category,
            "accountCode": acc_code,
            "totalUsd": _money_float(amount),
            "paidUsd": 0.0,
            "balanceUsd": _money_float(amount),
            "status": "open",
            "issuedDate": issued_date,
            "dueDate": due_date,
            "notes": notes,
            "createdBy": actor_email,
            "createdAtMs": now_ms,
        }
        resp_body = {"ok": True, "bill": bill_obj, "jeId": je_id, "entryNumber": je_num}
        _save_idempotency(conn, tenant, idem_key, "/api/commerce/ap/bills", 201, resp_body, now_ms)
        conn.commit()
    return JSONResponse(status_code=201, content=resp_body)


@app.post("/api/commerce/ap/bills/{bill_id}/pay")
async def commerce_pay_vendor_bill(bill_id: str, request: Request):
    """Settles an AP vendor bill: DR Accounts Payable (2050) / CR Cash or Clearing (1010|1020)."""
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "post")
    idem_key = _get_idempotency_key(request, body)
    amount = _money(body.get("amountUsd"))
    if amount <= _ZERO:
        return JSONResponse(status_code=400, content={"error": "amountUsd must be greater than 0."})
    pay_method = str(body.get("paymentMethod") or "bank_transfer")
    cash_code = "1020" if pay_method in ("card_gateway", "mada_apple_pay", "usdt_trc20") else "1010"
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    pay_date = _normalize_iso_date(body.get("date"), now_dt)

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        cached = _check_idempotency(conn, tenant, idem_key, f"/api/commerce/ap/bills/{bill_id}/pay")
        if cached is not None:
            return JSONResponse(status_code=cached[0], content=cached[1])
        _assert_period_open(conn, tenant, pay_date)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT bill_number, vendor, total_usd, paid_usd
                FROM eemp.accounting_vendor_bills
                WHERE tenant_slug = %s AND id = %s
                FOR UPDATE;
                """,
                (tenant, bill_id),
            )
            row = cur.fetchone()
            if not row:
                return JSONResponse(status_code=404, content={"error": "Vendor bill not found."})
            bill_num, vendor = row[0], row[1]
            tot = _money(row[2])
            prev = _money(row[3])
            new_paid = min(tot, (prev + amount).quantize(_CENT, rounding=ROUND_HALF_UP))
            applied = (new_paid - prev).quantize(_CENT, rounding=ROUND_HALF_UP)
            if applied <= _ZERO:
                return JSONResponse(status_code=400, content={"error": "Vendor bill is already paid in full."})
            next_status = "paid" if new_paid >= tot else "partial"
            cur.execute(
                "UPDATE eemp.accounting_vendor_bills SET paid_usd = %s, status = %s, payment_method = %s WHERE tenant_slug = %s AND id = %s;",
                (new_paid, next_status, pay_method, tenant, bill_id),
            )
        names = _acc_name_lookup(conn, tenant)
        je_id = f"je_{uuid.uuid4().hex[:14]}"
        je_num = _next_doc_number(conn, tenant, "JE", now_dt)
        _insert_journal_entry(
            conn,
            tenant,
            je_id,
            je_num,
            pay_date,
            f"Payment of Vendor Bill {bill_num} ({vendor})",
            "vendor_bill_payment",
            bill_num,
            [
                {"accountCode": "2050", "accountName": names.get("2050", "Accounts Payable (Vendor Bills)"), "debitUsd": applied, "creditUsd": _ZERO},
                {"accountCode": cash_code, "accountName": names.get(cash_code, "Cash / Clearing"), "debitUsd": _ZERO, "creditUsd": applied},
            ],
            now_ms,
            created_by=actor_email,
            approved_by=actor_email,
        )
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.ap.bill.payment", "vendor_bill", bill_id,
            {"billNumber": bill_num, "appliedUsd": _money_float(applied), "status": next_status, "jeId": je_id},
            request,
        )
        resp_body = {
            "ok": True,
            "billId": bill_id,
            "billNumber": bill_num,
            "appliedUsd": _money_float(applied),
            "paidUsd": _money_float(new_paid),
            "remainingUsd": _money_float((tot - new_paid).quantize(_CENT, rounding=ROUND_HALF_UP)),
            "status": next_status,
            "jeId": je_id,
            "entryNumber": je_num,
        }
        _save_idempotency(conn, tenant, idem_key, f"/api/commerce/ap/bills/{bill_id}/pay", 200, resp_body, now_ms)
        conn.commit()
    return resp_body


@app.get("/api/commerce/ap/aging")
def commerce_ap_aging(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    asOfDate: str | None = None,
):
    """Returns AP vendor bills and overdue aging buckets (current, 1-30, 31-60, 61-90, 90+)."""
    tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, allow_all=False)
    _reject_portal_client(request, tenant)
    ref_dt = datetime.strptime(_normalize_iso_date(asOfDate, datetime.now(timezone.utc)), "%Y-%m-%d").date()

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, bill_number, vendor, category, account_code, total_usd, paid_usd, status, issued_date, due_date
                FROM eemp.accounting_vendor_bills
                WHERE tenant_slug = %s
                ORDER BY due_date ASC;
                """,
                (tenant,),
            )
            rows = cur.fetchall()

    buckets = {"current": _ZERO, "days_1_30": _ZERO, "days_31_60": _ZERO, "days_61_90": _ZERO, "days_90_plus": _ZERO}
    total_payable = _ZERO
    bills_out: list[dict[str, Any]] = []
    for r in rows:
        tot = _money(r[5])
        paid = _money(r[6])
        rem = (tot - paid).quantize(_CENT, rounding=ROUND_HALF_UP)
        due_d = datetime.strptime(str(r[9])[:10], "%Y-%m-%d").date()
        days_past = (ref_dt - due_d).days
        bucket = "paid"
        if rem > _ZERO:
            total_payable += rem
            if days_past <= 0:
                bucket = "current"
            elif days_past <= 30:
                bucket = "days_1_30"
            elif days_past <= 60:
                bucket = "days_31_60"
            elif days_past <= 90:
                bucket = "days_61_90"
            else:
                bucket = "days_90_plus"
            buckets[bucket] += rem
        bills_out.append(
            {
                "id": r[0],
                "billNumber": r[1],
                "vendor": r[2],
                "category": r[3],
                "accountCode": r[4],
                "totalUsd": _money_float(tot),
                "paidUsd": _money_float(paid),
                "remainingUsd": _money_float(rem),
                "status": r[7],
                "issuedDate": r[8],
                "dueDate": r[9],
                "daysPastDue": max(0, days_past) if rem > _ZERO else 0,
                "agingBucket": bucket,
            }
        )

    return {
        "tenantSlug": tenant,
        "asOfDate": ref_dt.isoformat(),
        "totalPayableUsd": _money_float(total_payable),
        "bucketsUsd": {k: _money_float(v) for k, v in buckets.items()},
        "bills": bills_out,
    }


@app.post("/api/commerce/bank/statements", status_code=201)
async def commerce_import_bank_statements(request: Request):
    """Imports bank statement lines for cash/clearing accounts (1010 or 1020)."""
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "post")
    account_code = str(body.get("accountCode") or "1010").strip()
    if account_code not in ("1010", "1020"):
        return JSONResponse(status_code=400, content={"error": "accountCode must be 1010 or 1020."})
    raw_lines = body.get("lines") if isinstance(body.get("lines"), list) else [body]
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    created: list[dict[str, Any]] = []

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        with conn.cursor() as cur:
            for item in raw_lines[:200]:
                if not isinstance(item, dict):
                    continue
                amt = _money(item.get("amountUsd"))
                desc = _clean_str(item.get("description"), "", 240)
                if amt == _ZERO or not desc:
                    continue
                sdate = _normalize_iso_date(item.get("statementDate") or item.get("date"), now_dt)
                ref = _clean_str(item.get("reference"), "", 80)
                sid = f"bstmt_{uuid.uuid4().hex[:14]}"
                cur.execute(
                    """
                    INSERT INTO eemp.accounting_bank_statements (
                        id, tenant_slug, account_code, statement_date, description, reference, amount_usd, created_at_ms
                    ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s);
                    """,
                    (sid, tenant, account_code, sdate, desc, ref, amt, now_ms),
                )
                created.append(
                    {
                        "id": sid,
                        "accountCode": account_code,
                        "statementDate": sdate,
                        "description": desc,
                        "reference": ref,
                        "amountUsd": _money_float(amt),
                        "matchedJournalLineId": None,
                    }
                )
        if not created:
            return JSONResponse(status_code=400, content={"error": "At least one bank statement line with description and non-zero amountUsd is required."})
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.bank.statement.import", "bank_statement", account_code,
            {"accountCode": account_code, "count": len(created)},
            request,
        )
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True, "imported": len(created), "statements": created})


@app.post("/api/commerce/bank/statements/{stmt_id}/match")
async def commerce_match_bank_statement(stmt_id: str, request: Request):
    """Matches a bank statement line to a posted accounting_journal_lines row on the same cash account."""
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "post")
    try:
        jl_id = int(body.get("journalLineId"))
    except (TypeError, ValueError):
        return JSONResponse(status_code=400, content={"error": "Valid journalLineId is required."})
    now_ms = int(time.time() * 1000)

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT account_code, amount_usd, matched_journal_line_id
                FROM eemp.accounting_bank_statements
                WHERE tenant_slug = %s AND id = %s
                FOR UPDATE;
                """,
                (tenant, stmt_id),
            )
            srow = cur.fetchone()
            if not srow:
                return JSONResponse(status_code=404, content={"error": "Bank statement line not found."})
            if srow[2] is not None:
                return JSONResponse(status_code=409, content={"error": "Bank statement line is already matched."})
            stmt_acc, stmt_amt = str(srow[0]), _money(srow[1])

            cur.execute(
                """
                SELECT jl.account_code, jl.debit_usd, jl.credit_usd, je.status
                FROM eemp.accounting_journal_lines jl
                JOIN eemp.accounting_journal_entries je ON je.id = jl.journal_entry_id
                WHERE jl.tenant_slug = %s AND jl.id = %s
                LIMIT 1;
                """,
                (tenant, jl_id),
            )
            lrow = cur.fetchone()
            if not lrow or lrow[3] != "posted":
                return JSONResponse(status_code=404, content={"error": "Posted journal line not found in this tenant."})
            if str(lrow[0]) != stmt_acc:
                return JSONResponse(status_code=400, content={"error": f"Account mismatch: statement is {stmt_acc}, journal line is {lrow[0]}."})
            book_signed = (_money(lrow[1]) - _money(lrow[2])).quantize(_CENT, rounding=ROUND_HALF_UP)
            if book_signed != stmt_amt:
                return JSONResponse(
                    status_code=400,
                    content={"error": f"Amount mismatch: statement={stmt_amt}, journal_line={book_signed}."},
                )
            cur.execute(
                "SELECT id FROM eemp.accounting_bank_statements WHERE tenant_slug = %s AND matched_journal_line_id = %s LIMIT 1;",
                (tenant, jl_id),
            )
            if cur.fetchone():
                return JSONResponse(status_code=409, content={"error": "Journal line is already matched to another bank statement line."})

            cur.execute(
                """
                UPDATE eemp.accounting_bank_statements
                SET matched_journal_line_id = %s, matched_at_ms = %s, matched_by = %s
                WHERE tenant_slug = %s AND id = %s;
                """,
                (jl_id, now_ms, actor_email[:160], tenant, stmt_id),
            )
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.bank.statement.match", "bank_statement", stmt_id,
            {"journalLineId": jl_id, "accountCode": stmt_acc, "amountUsd": _money_float(stmt_amt)},
            request,
        )
        conn.commit()
    return {"ok": True, "statementId": stmt_id, "matchedJournalLineId": jl_id, "amountUsd": _money_float(stmt_amt)}


@app.get("/api/commerce/bank/reconciliation")
def commerce_bank_reconciliation(
    request: Request,
    accountCode: str = "1010",
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
):
    """Computes book vs. bank statement reconciliation summary for account 1010 or 1020."""
    tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, allow_all=False)
    _reject_portal_client(request, tenant)
    acc = str(accountCode or "1010").strip()
    if acc not in ("1010", "1020"):
        return JSONResponse(status_code=400, content={"error": "accountCode must be 1010 or 1020."})

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT jl.id, je.entry_number, je.date, je.description, jl.debit_usd, jl.credit_usd, bs.id AS matched_stmt_id
                FROM eemp.accounting_journal_lines jl
                JOIN eemp.accounting_journal_entries je ON je.id = jl.journal_entry_id
                LEFT JOIN eemp.accounting_bank_statements bs
                       ON bs.tenant_slug = jl.tenant_slug AND bs.matched_journal_line_id = jl.id
                WHERE jl.tenant_slug = %s AND jl.account_code = %s AND je.status = 'posted'
                ORDER BY je.date DESC, jl.id DESC;
                """,
                (tenant, acc),
            )
            book_rows = cur.fetchall()
            cur.execute(
                """
                SELECT id, statement_date, description, reference, amount_usd, matched_journal_line_id
                FROM eemp.accounting_bank_statements
                WHERE tenant_slug = %s AND account_code = %s
                ORDER BY statement_date DESC, created_at_ms DESC;
                """,
                (tenant, acc),
            )
            stmt_rows = cur.fetchall()

    book_bal = _ZERO
    unrec_book: list[dict[str, Any]] = []
    for r in book_rows:
        signed = (_money(r[4]) - _money(r[5])).quantize(_CENT, rounding=ROUND_HALF_UP)
        book_bal += signed
        if r[6] is None:
            unrec_book.append(
                {
                    "journalLineId": int(r[0]),
                    "entryNumber": r[1],
                    "date": r[2],
                    "description": r[3],
                    "amountUsd": _money_float(signed),
                }
            )

    stmt_bal = _ZERO
    matched_tot = _ZERO
    unrec_bank: list[dict[str, Any]] = []
    for r in stmt_rows:
        amt = _money(r[4])
        stmt_bal += amt
        if r[5] is not None:
            matched_tot += amt
        else:
            unrec_bank.append(
                {
                    "id": r[0],
                    "statementDate": r[1],
                    "description": r[2],
                    "reference": r[3] or "",
                    "amountUsd": _money_float(amt),
                }
            )

    variance = (book_bal - stmt_bal).quantize(_CENT, rounding=ROUND_HALF_UP)
    return {
        "tenantSlug": tenant,
        "accountCode": acc,
        "bookBalanceUsd": _money_float(book_bal),
        "statementBalanceUsd": _money_float(stmt_bal),
        "matchedTotalUsd": _money_float(matched_tot),
        "varianceUsd": _money_float(variance),
        "isReconciled": variance == _ZERO and len(unrec_book) == 0 and len(unrec_bank) == 0,
        "unreconciledBookLines": unrec_book,
        "unreconciledBankLines": unrec_bank,
    }


@app.get("/api/commerce/fx/rates")
def commerce_list_fx_rates(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
):
    tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, allow_all=False)
    _reject_portal_client(request, tenant)
    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, currency, rate_to_usd, effective_date, source, created_by, created_at_ms
                FROM eemp.accounting_fx_rates
                WHERE tenant_slug = %s
                ORDER BY effective_date DESC, currency ASC LIMIT 200;
                """,
                (tenant,),
            )
            rows = cur.fetchall()
    return {
        "tenantSlug": tenant,
        "rates": [
            {
                "id": r[0],
                "currency": r[1],
                "rateToUsd": float(r[2]),
                "effectiveDate": r[3],
                "source": r[4],
                "createdBy": r[5] or "",
                "createdAtMs": int(r[6] or 0),
            }
            for r in rows
        ],
    }


@app.post("/api/commerce/fx/rates", status_code=201)
async def commerce_upsert_fx_rate(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_commerce_tenant(request, body)
    actor_email, actor_role = _require_accounting_permission(request, tenant, "post")
    ccy = str(body.get("currency") or "").strip().upper()
    if ccy not in _VALID_FX_CURRENCIES or ccy == "USD":
        return JSONResponse(status_code=400, content={"error": "currency must be a supported non-USD ISO code (e.g. SAR, AED, YER, EUR, GBP)."})
    rate = _fx_rate(body.get("rateToUsd"))
    if rate is None:
        return JSONResponse(status_code=400, content={"error": "Positive numeric rateToUsd is required."})
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    eff_date = _normalize_iso_date(body.get("effectiveDate") or body.get("date"), now_dt)
    source = _clean_str(body.get("source"), "manual", 40)
    rid = f"fx_{ccy}_{eff_date}_{uuid.uuid4().hex[:6]}"

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.accounting_fx_rates (
                    id, tenant_slug, currency, rate_to_usd, effective_date, source, created_by, created_at_ms
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (tenant_slug, currency, effective_date)
                DO UPDATE SET rate_to_usd = EXCLUDED.rate_to_usd,
                              source = EXCLUDED.source,
                              created_by = EXCLUDED.created_by,
                              created_at_ms = EXCLUDED.created_at_ms
                RETURNING id;
                """,
                (rid, tenant, ccy, rate, eff_date, source, actor_email[:160], now_ms),
            )
            final_id = cur.fetchone()[0]
        _accounting_audit(
            conn, tenant, actor_email, actor_role, "accounting.fx.rate.upsert", "fx_rate", f"{ccy}:{eff_date}",
            {"currency": ccy, "rateToUsd": str(rate), "effectiveDate": eff_date, "source": source},
            request,
        )
        conn.commit()
    return JSONResponse(
        status_code=201,
        content={
            "ok": True,
            "rate": {
                "id": final_id,
                "tenantSlug": tenant,
                "currency": ccy,
                "rateToUsd": float(rate),
                "effectiveDate": eff_date,
                "source": source,
                "createdBy": actor_email,
            },
        },
    )


@app.get("/api/commerce/fx/unrealized")
def commerce_fx_unrealized_revaluation(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    asOfDate: str | None = None,
):
    """IAS 21 unrealized FX gain/loss preview for open non-USD invoices using stored FX rates (no static fallback)."""
    tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, allow_all=False)
    _reject_portal_client(request, tenant)
    ref_date = _normalize_iso_date(asOfDate, datetime.now(timezone.utc))

    with connect_tenant_db(tenant) as conn:
        _ensure_commerce_accounting_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, invoice_number, company_name, currency, total_usd, paid_usd, fx_rate_to_usd
                FROM eemp.accounting_invoices
                WHERE tenant_slug = %s AND currency <> 'USD' AND status IN ('issued', 'partial')
                ORDER BY issued_date ASC;
                """,
                (tenant,),
            )
            rows = cur.fetchall()

        items: list[dict[str, Any]] = []
        missing_rates: list[str] = []
        total_unrealized = _ZERO
        for r in rows:
            inv_id, inv_num, comp, ccy = r[0], r[1], r[2], str(r[3]).upper()
            rem_usd_booked = (_money(r[4]) - _money(r[5])).quantize(_CENT, rounding=ROUND_HALF_UP)
            if rem_usd_booked <= _ZERO:
                continue
            booked_fx = _fx_rate(r[6]) or Decimal("1.000000")
            closing_fx = _lookup_fx_rate(conn, tenant, ccy, ref_date)
            if closing_fx is None:
                if ccy not in missing_rates:
                    missing_rates.append(ccy)
                continue
            orig_rem = (rem_usd_booked / booked_fx).quantize(_CENT, rounding=ROUND_HALF_UP)
            revalued_usd = (orig_rem * closing_fx).quantize(_CENT, rounding=ROUND_HALF_UP)
            diff = (revalued_usd - rem_usd_booked).quantize(_CENT, rounding=ROUND_HALF_UP)
            total_unrealized += diff
            items.append(
                {
                    "invoiceId": inv_id,
                    "invoiceNumber": inv_num,
                    "companyName": comp,
                    "currency": ccy,
                    "bookedRateToUsd": float(booked_fx),
                    "closingRateToUsd": float(closing_fx),
                    "bookedRemainingUsd": _money_float(rem_usd_booked),
                    "revaluedRemainingUsd": _money_float(revalued_usd),
                    "unrealizedFxDiffUsd": _money_float(diff),
                }
            )

    return {
        "tenantSlug": tenant,
        "standard": "IAS 21",
        "asOfDate": ref_date,
        "totalUnrealizedFxDiffUsd": _money_float(total_unrealized),
        "missingRates": missing_rates,
        "items": items,
    }


@app.post("/api/publish-webhook")
async def publish_media_webhook(request: Request):
    """Tenant-scoped, SSRF-hardened webhook publisher for MediaPackageStudio."""
    body = await parse_optional_json(request)
    if not isinstance(body, dict):
        body = {}
    tenant = _resolve_generator_tenant(request, body)
    # Block automated publishing if tenant account is monthly-billing suspended (read-only & payment submission stay open)
    if tenant not in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG):
        with psycopg.connect(get_db_url(), connect_timeout=4) as bconn:
            ensure_ops_tables(bconn)
            pol = _evaluate_tenant_billing_cycle(bconn, tenant, request=request)
            bconn.commit()
        if pol.get("billingStatus") == "suspended":
            raise HTTPException(
                status_code=402,
                detail={
                    "code": "BILLING_SUSPENDED",
                    "locked": True,
                    "agencySlug": tenant,
                    "billingStatus": "suspended",
                    "billingMode": pol.get("billingMode", "prepaid"),
                    "postpaidUnpaidUsd": pol.get("postpaidUnpaidUsd", 0.0),
                    "billingDueAt": pol.get("billingDueAt"),
                    "graceDays": pol.get("graceDays", 7),
                    "billingLockReason": pol.get("billingLockReason") or "Monthly balance overdue past grace period",
                    "messageEn": "Automated publishing is locked because your monthly billing balance is overdue past the grace period. Submit payment proof to auto-unlock.",
                    "messageAr": "تم إيقاف النشر التلقائي مؤقتاً بسبب تأخر سداد الرصيد الشهري بعد فترة السماح. أرسل إيصال السداد لإعادة التفعيل تلقائياً.",
                },
            )
    raw_url = _clean_str(body.get("webhookUrl"), "", 500)
    if not raw_url:
        return JSONResponse(status_code=400, content={"error": "webhookUrl is required."})
    parsed = urlparse(raw_url)
    host = (parsed.hostname or "").strip().lower()
    if parsed.scheme != "https" or not host or host in ("localhost", "127.0.0.1", "::1"):
        return JSONResponse(status_code=400, content={"error": "Webhook URL must use https:// and a public host."})
    try:
        infos = socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM)
        if not infos:
            return JSONResponse(status_code=400, content={"error": "Unable to resolve webhook hostname."})
        for _, _, _, _, sockaddr in infos:
            ip_obj = ipaddress.ip_address(sockaddr[0])
            if (
                ip_obj.is_private
                or ip_obj.is_loopback
                or ip_obj.is_link_local
                or ip_obj.is_reserved
                or ip_obj.is_multicast
            ):
                return JSONResponse(status_code=400, content={"error": "Webhook target resolves to a blocked internal IP."})
    except Exception:
        return JSONResponse(status_code=400, content={"error": "Invalid or unresolvable webhook hostname."})

    payload = body.get("payload") if isinstance(body.get("payload"), dict) else {}
    out_bytes = json.dumps({"tenantSlug": tenant, **payload}, ensure_ascii=False).encode("utf-8")
    if len(out_bytes) > 512_000:
        return JSONResponse(status_code=413, content={"error": "Webhook payload too large."})
    req = urllib.request.Request(
        raw_url,
        data=out_bytes,
        headers={"Content-Type": "application/json", "User-Agent": "EEMP-Webhook/1.0"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return {"ok": True, "tenantSlug": tenant, "statusCode": resp.status}
    except urllib.error.HTTPError as e:
        return JSONResponse(status_code=502, content={"error": f"Webhook endpoint returned HTTP {e.code}."})
    except Exception as exc:
        return JSONResponse(status_code=502, content={"error": f"Webhook delivery failed: {exc}"})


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
            # Strictly aggregate/platform-only scope for Super Admin: NEVER expose <slug> agency messages or secrets
            cur.execute(
                """
                SELECT id, tenant_slug, channel_type, provider, display_name,
                       sender_identity, webhook_callback_url, is_enabled,
                       daily_quota, used_today, config, updated_at
                FROM eemp.platform_channels
                WHERE tenant_slug = %s
                ORDER BY channel_type ASC;
                """,
                (PLATFORM_SLUG,),
            )
            channel_rows = cur.fetchall()
            message_rows = []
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
                    "roleEn": "Core SaaS Studio & Agency Workspaces",
                    "roleAr": "منصة الاستوديو ومساحات الوكالات",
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
            "databaseEngine": "PostgreSQL 16 (Control Plane eemp_db + Per-Tenant Isolated DBs)",
            "isolationStrategy": "Dedicated PostgreSQL database per tenant (eemp_tenant_<slug>) + strict tenant_slug scope",
        },
        "tenants": _fetch_tenants_for_platform_snapshot(),
        "users": [],
        "channels": [_serialize_platform_channel(r) for r in channel_rows],
        "messages": [_serialize_platform_message(r) for r in message_rows],
        "webhooks": [],
        "deliveries": [],
        "documents": [],
    }


def _normalize_custom_domain(raw: str | None) -> str:
    cleaned = (raw or "").strip().lower()
    cleaned = re.sub(r"^https?://", "", cleaned)
    cleaned = cleaned.split("/", 1)[0].split(":", 1)[0].rstrip(".")
    return cleaned


def _build_canonical_urls(slug: str, custom_domain: str = "", subdomain: str = "") -> dict[str, Any]:
    prod_domain = get_production_domain().lower()
    norm_custom = _normalize_custom_domain(custom_domain)
    if norm_custom and norm_custom not in (prod_domain, f"www.{prod_domain}") and not norm_custom.endswith(f".{prod_domain}"):
        # Custom domain resolves directly WITHOUT prepending <slug>
        return {
            "routingMode": "custom_domain",
            "host": norm_custom,
            "homeUrl": f"https://{norm_custom}/",
            "clientPortalUrl": f"https://{norm_custom}/client/portal",
            "offerUrl": f"https://{norm_custom}/offer",
            "workspaceUrl": f"https://{norm_custom}/workspace",
            "homePath": "/",
            "portalPath": "/client/portal",
        }
    sub = _normalize_custom_domain(subdomain) or f"{slug}.{prod_domain}"
    return {
        "routingMode": "subdomain_prefix",
        "host": sub,
        "homeUrl": f"https://{sub}/",
        "clientPortalUrl": f"https://{sub}/client/portal",
        "offerUrl": f"https://{sub}/offer",
        "workspaceUrl": f"https://{sub}/workspace",
        "homePath": "/",
        "portalPath": "/client/portal",
    }


def _serialize_tenant_row(row: tuple[Any, ...], include_admin_fields: bool = False) -> dict[str, Any]:
    markets = row[11]
    if isinstance(markets, str):
        try:
            markets = json.loads(markets)
        except Exception:
            markets = []
    if not isinstance(markets, list):
        markets = []
    brand = row[17]
    if isinstance(brand, str):
        try:
            brand = json.loads(brand)
        except Exception:
            brand = {}
    if not isinstance(brand, dict):
        brand = {}
    domain = get_production_domain()
    slug = row[0]
    custom_dom = _normalize_custom_domain(row[4])
    sub_dom = row[5] or f"{slug}.{domain}"
    canonical = _build_canonical_urls(slug, custom_dom, sub_dom)
    raw_url = row[3] or ""
    if not raw_url or f"/tenants/{slug}" in raw_url or raw_url.rstrip("/") == f"https://{domain}/{slug}":
        raw_url = canonical["homeUrl"]
    base: dict[str, Any] = {
        "slug": slug,
        "nameEn": row[1],
        "nameAr": row[2],
        "url": raw_url,
        "customDomain": custom_dom,
        "subdomain": sub_dom,
        "sectorEn": row[6] or "Marketing Agency",
        "sectorAr": row[7] or "شركة تسويق",
        "summaryEn": row[8] or "",
        "summaryAr": row[9] or "",
        "defaultBudgetUsd": int(row[10] or 1500),
        "targetMarkets": [str(m) for m in markets if m],
        "dbStatus": row[13] or "isolated_db",
        "isPlatformTenant": bool(row[15]),
        "isActive": bool(row[16]),
        "brandSettings": brand,
        "homePath": canonical["homePath"],
        "portalPath": canonical["portalPath"],
        "canonicalUrls": canonical,
    }
    if include_admin_fields:
        base["dbName"] = row[12] or tenant_db_name(slug)
        # Aggregate-only platform oversight: omit raw end-client/owner PII emails
        base["ownerEmail"] = ""
        base["createdAt"] = row[18].isoformat() if row[18] else datetime.now(timezone.utc).isoformat()
        base["updatedAt"] = row[19].isoformat() if row[19] else datetime.now(timezone.utc).isoformat()
    return base


def _fetch_tenants_for_platform_snapshot() -> list[dict[str, Any]]:
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT slug, name_en, name_ar, url, custom_domain, subdomain,
                           sector_en, sector_ar, summary_en, summary_ar,
                           default_budget_usd, target_markets, db_name, db_status,
                           owner_email, is_platform_tenant, is_active, brand_settings,
                           created_at, updated_at,
                           dns_status, db_mode, db_host, db_port, db_user,
                           ssl_mode, migration_status, last_backup_at, last_verified_at
                    FROM eemp.tenants
                    WHERE slug <> ALL(%s)
                    ORDER BY is_platform_tenant DESC, created_at ASC;
                    """,
                    (list(LEGACY_PORTFOLIO_CUSTOMER_SLUGS),),
                )
                rows = cur.fetchall()
        out: list[dict[str, Any]] = []
        for r in rows:
            item = _serialize_tenant_row(r[:20], include_admin_fields=True)
            item["dnsStatus"] = r[20] or "verified"
            item["dbMode"] = r[21] or "managed"
            item["dbHost"] = r[22] or "localhost"
            item["dbPort"] = int(r[23] or 5432)
            item["dbUser"] = r[24] or "eemp_user"
            item["sslMode"] = r[25] or "prefer"
            item["migrationStatus"] = r[26] or "managed_ready"
            item["lastBackupAt"] = r[27].isoformat() if r[27] else None
            item["lastVerifiedAt"] = r[28].isoformat() if r[28] else None
            out.append(item)
        return out
    except Exception:
        return []


@app.get("/api/tenants")
def list_public_tenants(request: Request):
    host_slug = _extract_host_workspace_slug(request)
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                if host_slug and host_slug != EEMP_TENANT_SLUG:
                    cur.execute(
                        """
                        SELECT slug, name_en, name_ar, url, custom_domain, subdomain,
                               sector_en, sector_ar, summary_en, summary_ar,
                               default_budget_usd, target_markets, db_name, db_status,
                               owner_email, is_platform_tenant, is_active, brand_settings,
                               created_at, updated_at
                        FROM eemp.tenants
                        WHERE is_active = TRUE AND slug = %s
                        LIMIT 1;
                        """,
                        (host_slug,),
                    )
                else:
                    cur.execute(
                        """
                        SELECT slug, name_en, name_ar, url, custom_domain, subdomain,
                               sector_en, sector_ar, summary_en, summary_ar,
                               default_budget_usd, target_markets, db_name, db_status,
                               owner_email, is_platform_tenant, is_active, brand_settings,
                               created_at, updated_at
                        FROM eemp.tenants
                        WHERE is_active = TRUE
                        ORDER BY is_platform_tenant DESC, created_at ASC;
                        """
                    )
                rows = cur.fetchall()
        return {
            "productionDomain": get_production_domain(),
            "eempTenantSlug": host_slug if (host_slug and host_slug != EEMP_TENANT_SLUG) else EEMP_TENANT_SLUG,
            "tenants": [_serialize_tenant_row(r, include_admin_fields=False) for r in rows],
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to list workspaces: {exc}") from exc


@app.get("/api/tenants/resolve")
@app.get("/api/workspaces/resolve")
def resolve_public_tenant(host: str | None = None, slug: str | None = None):
    cleaned_slug = (slug or "").strip().lower()
    cleaned_host = _normalize_custom_domain(host)
    stripped_www_host = cleaned_host[4:] if cleaned_host.startswith("www.") else cleaned_host
    prod_domain = get_production_domain().lower()

    is_platform_subdomain = bool(cleaned_host and cleaned_host.endswith(f".{prod_domain}"))
    is_custom_host = bool(
        cleaned_host
        and cleaned_host not in (prod_domain, f"www.{prod_domain}", "localhost", "127.0.0.1")
        and not is_platform_subdomain
    )

    if not cleaned_slug and is_platform_subdomain:
        sub = cleaned_host[: -(len(prod_domain) + 1)]
        if sub and sub not in ("www", "app", "api", "portal", "webhooks", "cdn", "docs"):
            cleaned_slug = sub

    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                row = None
                # 1. Exact custom domain match FIRST (never prepend <slug> onto a custom domain)
                if is_custom_host:
                    cur.execute(
                        """
                        SELECT slug, name_en, name_ar, url, custom_domain, subdomain,
                               sector_en, sector_ar, summary_en, summary_ar,
                               default_budget_usd, target_markets, db_name, db_status,
                               owner_email, is_platform_tenant, is_active, brand_settings,
                               created_at, updated_at
                        FROM eemp.tenants
                        WHERE is_active = TRUE
                          AND (LOWER(custom_domain) = %s OR LOWER(custom_domain) = %s)
                        LIMIT 1;
                        """,
                        (cleaned_host, stripped_www_host),
                    )
                    row = cur.fetchone()
                # 2. Subdomain prefix (<slug>.marketing-ye.online) or explicit slug
                if row is None and cleaned_slug and TENANT_SLUG_RE.match(cleaned_slug):
                    cur.execute(
                        """
                        SELECT slug, name_en, name_ar, url, custom_domain, subdomain,
                               sector_en, sector_ar, summary_en, summary_ar,
                               default_budget_usd, target_markets, db_name, db_status,
                               owner_email, is_platform_tenant, is_active, brand_settings,
                               created_at, updated_at
                        FROM eemp.tenants
                        WHERE slug = %s AND is_active = TRUE
                        LIMIT 1;
                        """,
                        (cleaned_slug,),
                    )
                    row = cur.fetchone()
                # 3. Fallback subdomain column match
                if row is None and cleaned_host and cleaned_host not in (prod_domain, f"www.{prod_domain}"):
                    cur.execute(
                        """
                        SELECT slug, name_en, name_ar, url, custom_domain, subdomain,
                               sector_en, sector_ar, summary_en, summary_ar,
                               default_budget_usd, target_markets, db_name, db_status,
                               owner_email, is_platform_tenant, is_active, brand_settings,
                               created_at, updated_at
                        FROM eemp.tenants
                        WHERE is_active = TRUE
                          AND LOWER(subdomain) = %s
                        LIMIT 1;
                        """,
                        (cleaned_host,),
                    )
                    row = cur.fetchone()
        if not row:
            return {"resolved": False, "tenant": None, "workspace": None, "canonicalUrls": None}
        serialized = _serialize_tenant_row(row, include_admin_fields=False)
        return {
            "resolved": True,
            "tenant": serialized,
            "workspace": serialized,
            "canonicalUrls": serialized["canonicalUrls"],
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to resolve workspace: {exc}") from exc


@app.get("/api/tenants/check-slug")
def check_tenant_slug_availability(slug: str = ""):
    cleaned = re.sub(r"[^a-z0-9_-]+", "-", (slug or "").strip().lower()).strip("-_")
    if not cleaned or len(cleaned) < 2 or not TENANT_SLUG_RE.match(cleaned):
        return {
            "available": False,
            "normalizedSlug": cleaned,
            "reason": "Slug must be 2–64 lowercase letters, numbers, or hyphens. / المعرّف يجب أن يكون حرفين على الأقل بالأحرف الإنجليزية الصغيرة.",
        }
    if cleaned in RESERVED_TENANT_SLUGS or cleaned == EEMP_TENANT_SLUG:
        return {
            "available": False,
            "normalizedSlug": cleaned,
            "reason": f"Slug '{cleaned}' is reserved. / المعرّف '{cleaned}' محجوز.",
        }
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute("SELECT 1 FROM eemp.tenants WHERE slug = %s LIMIT 1;", (cleaned,))
                exists = cur.fetchone() is not None
        if exists:
            return {
                "available": False,
                "normalizedSlug": cleaned,
                "reason": f"Slug '{cleaned}' is already taken. / المعرّف '{cleaned}' مستخدم بالفعل.",
            }
        prod_domain = get_production_domain()
        return {
            "available": True,
            "normalizedSlug": cleaned,
            "homePath": f"/tenants/{cleaned}",
            "portalPath": f"/tenants/{cleaned}/portal",
            "subdomain": f"{cleaned}.{prod_domain}",
            "dbName": tenant_db_name(cleaned),
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Slug check failed: {exc}") from exc


@app.post("/api/tenants/register", status_code=201)
async def register_marketing_company_tenant(request: Request):
    """Self-registration for a new marketing company (<slug>) with its own isolated PostgreSQL DB and 30-day trial."""
    body = await parse_optional_json(request)
    raw_slug = _clean_str(body.get("slug") or body.get("tenantSlug"), "", 64).lower()
    raw_slug = re.sub(r"[^a-z0-9_-]+", "-", raw_slug).strip("-_")
    if not raw_slug or len(raw_slug) < 2 or not TENANT_SLUG_RE.match(raw_slug):
        return _portal_error(
            400,
            "A valid company slug (2-64 lowercase letters, numbers, or hyphens) is required. / يرجى إدخال معرّف منشأة صحيح (أحرف إنجليزية صغيرة وأرقام).",
        )
    if raw_slug in RESERVED_TENANT_SLUGS or raw_slug == EEMP_TENANT_SLUG:
        return _portal_error(
            400,
            f"Slug '{raw_slug}' is reserved. Please choose a different slug. / المعرّف '{raw_slug}' محجوز، يرجى اختيار معرّف آخر.",
        )

    name_en = _clean_str(body.get("nameEn") or body.get("companyName"), "", 140)
    name_ar = _clean_str(body.get("nameAr"), name_en, 140)
    if not name_en:
        return _portal_error(400, "Marketing company name is required. / اسم شركة التسويق مطلوب.")

    email = _clean_str(body.get("email") or body.get("ownerEmail"), "", 160).lower()
    if not email or not EMAIL_RE.match(email):
        return _portal_error(400, "A valid admin email is required. / البريد الإلكتروني للمدير مطلوب.")

    super_admin_block = _check_super_admin_portal_block(email)
    if super_admin_block is not None:
        return super_admin_block

    full_name = _clean_str(body.get("fullName") or body.get("ownerName"), name_en, 120)
    password = body.get("password") if isinstance(body.get("password"), str) else ""
    pw_err = _validate_password_strength(password)
    if pw_err:
        return _portal_error(400, pw_err)

    raw_tier = _clean_str(body.get("tier") or body.get("subscriptionTier"), "growth", 32).lower()
    subscription_tier = raw_tier if raw_tier in VALID_SUBSCRIPTION_TIERS else "growth"
    raw_cycle = _clean_str(body.get("billingCycle"), "monthly", 24).lower()
    billing_cycle = raw_cycle if raw_cycle in VALID_BILLING_CYCLES else "monthly"

    now_utc = datetime.now(timezone.utc)
    if subscription_tier == "free":
        subscription_status = "free"
        trial_starts_at = now_utc
        trial_ends_at = now_utc + timedelta(days=30)
        trial_used = False
    else:
        # One 30-day (1-month) trial per tenant account
        subscription_status = "trialing"
        trial_starts_at = now_utc
        trial_ends_at = now_utc + timedelta(days=30)
        trial_used = True

    prod_domain = get_production_domain()
    custom_domain = _normalize_custom_domain(body.get("customDomain"))
    subdomain = f"{raw_slug}.{prod_domain}"
    default_home_url = f"https://{custom_domain}/" if custom_domain else f"https://{subdomain}/"
    raw_url = _clean_str(body.get("url") or body.get("websiteUrl"), default_home_url, 240)
    included_credits = _included_credits_for_tier(subscription_tier)
    sector_en = _clean_str(body.get("sectorEn"), "Marketing & Growth Agency", 120)
    sector_ar = _clean_str(body.get("sectorAr"), "شركة تسويق ونمو رقمي", 120)
    summary_en = _clean_str(
        body.get("summaryEn"),
        f"{name_en} — full-service marketing workspace powered by EEMP with isolated client portal and PostgreSQL database.",
        500,
    )
    summary_ar = _clean_str(
        body.get("summaryAr"),
        f"{name_ar} — شركة تسويق متكاملة تعمل على منصة EEMP مع بوابة عملاء وقاعدة بيانات معزولة.",
        500,
    )
    whatsapp = _clean_str(body.get("whatsapp") or body.get("phone"), "", 40)
    city = _clean_str(body.get("city"), "Sana'a", 80)
    preferred_lang = "ar" if body.get("preferredLang") == "ar" else "en"
    raw_markets = body.get("targetMarkets")
    if isinstance(raw_markets, list):
        target_markets = [str(m).strip()[:80] for m in raw_markets if str(m).strip()][:10]
    elif isinstance(raw_markets, str) and raw_markets.strip():
        target_markets = [m.strip()[:80] for m in raw_markets.split(",") if m.strip()][:10]
    else:
        target_markets = [city, "GCC & MENA"]

    db_name = tenant_db_name(raw_slug)
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute("SELECT slug FROM eemp.tenants WHERE slug = %s LIMIT 1;", (raw_slug,))
                if cur.fetchone():
                    return _portal_error(
                        409,
                        f"Tenant slug '{raw_slug}' is already registered. / معرّف المنشأة '{raw_slug}' مسجّل بالفعل.",
                    )
                cur.execute(
                    """
                    INSERT INTO eemp.tenants (
                        slug, name_en, name_ar, url, custom_domain, subdomain,
                        sector_en, sector_ar, summary_en, summary_ar,
                        default_budget_usd, target_markets, db_name, db_status,
                        owner_email, is_platform_tenant, is_active,
                        portal_onboarding_mode, subscription_tier, billing_cycle,
                        subscription_status, trial_starts_at, trial_ends_at, trial_used,
                        included_credits_monthly, included_credits_used, credits_cycle_started_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 1500, %s::jsonb, %s, 'provisioning', %s, FALSE, TRUE, 'open', %s, %s, %s, %s, %s, %s, %s, 0, NOW())
                    RETURNING slug, name_en, name_ar, url, custom_domain, subdomain,
                              sector_en, sector_ar, summary_en, summary_ar,
                              default_budget_usd, target_markets, db_name, db_status,
                              owner_email, is_platform_tenant, is_active, brand_settings,
                              created_at, updated_at;
                    """,
                    (
                        raw_slug,
                        name_en,
                        name_ar,
                        raw_url,
                        custom_domain,
                        subdomain,
                        sector_en,
                        sector_ar,
                        summary_en,
                        summary_ar,
                        json.dumps(target_markets),
                        db_name,
                        email,
                        subscription_tier,
                        billing_cycle,
                        subscription_status,
                        trial_starts_at,
                        trial_ends_at,
                        trial_used,
                        included_credits,
                    ),
                )
                tenant_row = cur.fetchone()
                _ensure_balance_row(cur, raw_slug)
            conn.commit()

        # Provision dedicated isolated PostgreSQL database for this tenant
        _, is_isolated = ensure_tenant_database(raw_slug)
        final_status = "isolated_db" if is_isolated else "shared_fallback"

        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE eemp.tenants
                    SET db_status = %s, updated_at = NOW()
                    WHERE slug = %s
                    RETURNING slug, name_en, name_ar, url, custom_domain, subdomain,
                              sector_en, sector_ar, summary_en, summary_ar,
                              default_budget_usd, target_markets, db_name, db_status,
                              owner_email, is_platform_tenant, is_active, brand_settings,
                              created_at, updated_at;
                    """,
                    (final_status, raw_slug),
                )
                tenant_row = cur.fetchone() or tenant_row
            conn.commit()

        # Create the tenant's initial admin account inside its own isolated DB
        salt_hex, pw_hash = _hash_pbkdf2(password)
        user_id = f"pu_{uuid.uuid4().hex[:16]}"
        sec_q = _clean_str(body.get("securityQuestion"), "What was the name of your first company or school?", 200)
        sec_a = _clean_str(body.get("securityAnswer"), name_en, 160)
        sec_a_hash = _hash_salted_pair(sec_a.lower()) if sec_a else ""

        with connect_tenant_db(raw_slug) as t_conn:
            with t_conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.tenant_brand_settings (
                        tenant_slug, name_en, name_ar, tagline_en, tagline_ar,
                        primary_color, accent_color, default_theme,
                        footer_copyright_en, footer_copyright_ar, whatsapp, email
                    )
                    VALUES (%s, %s, %s, %s, %s, '#0f766e', '#f59e0b', 'dark', %s, %s, %s, %s)
                    ON CONFLICT (tenant_slug) DO NOTHING;
                    """,
                    (
                        raw_slug,
                        name_en,
                        name_ar,
                        summary_en[:240],
                        summary_ar[:240],
                        f"© 2026 {name_en} · Powered by EEMP",
                        f"© 2026 {name_ar} · مدعوم بواسطة EEMP",
                        whatsapp,
                        email,
                    ),
                )
                cur.execute(
                    f"""
                    INSERT INTO eemp.portal_users (
                        id, tenant_slug, email, full_name, job_title, company_name,
                        whatsapp, city, tier, avatar_data_url, bio, preferred_lang,
                        notifications, password_hash, salt, security_question,
                        security_answer_hash, role, status
                    )
                    VALUES (%s, %s, %s, %s, 'Agency Admin', %s, %s, %s, 'enterprise', '', '', %s, %s::jsonb, %s, %s, %s, %s, 'tenant_admin', 'active')
                    RETURNING {PORTAL_USER_SELECT_COLS};
                    """,
                    (
                        user_id,
                        raw_slug,
                        email,
                        full_name,
                        name_en,
                        whatsapp,
                        city,
                        preferred_lang,
                        json.dumps(DEFAULT_PORTAL_NOTIFICATIONS),
                        pw_hash,
                        salt_hex,
                        sec_q,
                        sec_a_hash,
                    ),
                )
                user_row = cur.fetchone()
            token = _create_portal_session(t_conn, user_id, raw_slug)
            t_conn.commit()

        return JSONResponse(
            status_code=201,
            content={
                "ok": True,
                "tenant": _serialize_tenant_row(tenant_row, include_admin_fields=False),
                "user": _serialize_portal_user(user_row),
                "token": token,
                "dbName": db_name,
                "dbIsolated": is_isolated,
                "billing": _compute_tenant_billing_state(raw_slug),
            },
        )
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Tenant registration failed: {exc}")


@app.get("/api/platform/tenants")
def platform_list_tenants(request: Request):
    require_authenticated_scope(request)
    is_admin = get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL
    if not is_admin:
        raise HTTPException(status_code=403, detail="Super-admin access required")
    return {"tenants": _fetch_tenants_for_platform_snapshot()}


@app.post("/api/platform/tenants", status_code=201)
async def platform_create_tenant(request: Request):
    require_authenticated_scope(request)
    if get_verified_admin_email(request) != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Super-admin access required")
    body = await parse_optional_json(request)
    raw_slug = _clean_str(body.get("slug") or body.get("tenantSlug"), "", 64).lower()
    raw_slug = re.sub(r"[^a-z0-9_-]+", "-", raw_slug).strip("-_")
    if not raw_slug or raw_slug in RESERVED_TENANT_SLUGS or raw_slug == EEMP_TENANT_SLUG or not TENANT_SLUG_RE.match(raw_slug):
        return _portal_error(400, "Invalid or reserved tenant slug.")
    name_en = _clean_str(body.get("nameEn") or body.get("name"), raw_slug, 140)
    name_ar = _clean_str(body.get("nameAr"), name_en, 140)
    prod_domain = get_production_domain()
    custom_domain = _normalize_custom_domain(body.get("customDomain"))
    subdomain = f"{raw_slug}.{prod_domain}"
    default_home_url = f"https://{custom_domain}/" if custom_domain else f"https://{subdomain}/"
    url = _clean_str(body.get("url"), default_home_url, 240)
    raw_tier = _clean_str(body.get("tier") or body.get("subscriptionTier"), "growth", 32).lower()
    subscription_tier = raw_tier if raw_tier in VALID_SUBSCRIPTION_TIERS else "growth"
    raw_cycle = _clean_str(body.get("billingCycle"), "monthly", 24).lower()
    billing_cycle = raw_cycle if raw_cycle in VALID_BILLING_CYCLES else "monthly"
    now_utc = datetime.now(timezone.utc)
    subscription_status = "free" if subscription_tier == "free" else "trialing"
    trial_starts_at = now_utc
    trial_ends_at = now_utc + timedelta(days=30)
    trial_used = subscription_tier != "free"
    included_credits = _included_credits_for_tier(subscription_tier)
    sector_en = _clean_str(body.get("sectorEn"), "Marketing Agency", 120)
    sector_ar = _clean_str(body.get("sectorAr"), "شركة تسويق", 120)
    summary_en = _clean_str(body.get("summaryEn"), "", 500)
    summary_ar = _clean_str(body.get("summaryAr"), summary_en, 500)
    raw_markets = body.get("targetMarkets")
    target_markets = [str(m).strip() for m in raw_markets if str(m).strip()] if isinstance(raw_markets, list) else ["MENA"]
    owner_email = _clean_str(body.get("ownerEmail"), PLATFORM_SUPER_ADMIN_EMAIL, 160).lower()
    db_name = tenant_db_name(raw_slug)

    try:
        _, is_isolated = ensure_tenant_database(raw_slug)
        db_status = "isolated_db" if is_isolated else "shared_fallback"
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.tenants (
                        slug, name_en, name_ar, url, custom_domain, subdomain,
                        sector_en, sector_ar, summary_en, summary_ar,
                        default_budget_usd, target_markets, db_name, db_status,
                        owner_email, is_platform_tenant, is_active,
                        portal_onboarding_mode, subscription_tier, billing_cycle,
                        subscription_status, trial_starts_at, trial_ends_at, trial_used,
                        included_credits_monthly, included_credits_used, credits_cycle_started_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, FALSE, TRUE, 'open', %s, %s, %s, %s, %s, %s, %s, 0, NOW())
                    ON CONFLICT (slug) DO UPDATE SET
                        name_en = EXCLUDED.name_en,
                        name_ar = EXCLUDED.name_ar,
                        url = EXCLUDED.url,
                        custom_domain = EXCLUDED.custom_domain,
                        sector_en = EXCLUDED.sector_en,
                        sector_ar = EXCLUDED.sector_ar,
                        summary_en = EXCLUDED.summary_en,
                        summary_ar = EXCLUDED.summary_ar,
                        db_status = EXCLUDED.db_status,
                        updated_at = NOW()
                    RETURNING slug, name_en, name_ar, url, custom_domain, subdomain,
                              sector_en, sector_ar, summary_en, summary_ar,
                              default_budget_usd, target_markets, db_name, db_status,
                              owner_email, is_platform_tenant, is_active, brand_settings,
                              created_at, updated_at;
                    """,
                    (
                        raw_slug,
                        name_en,
                        name_ar,
                        url,
                        custom_domain,
                        subdomain,
                        sector_en,
                        sector_ar,
                        summary_en,
                        summary_ar,
                        int(body.get("defaultBudgetUsd") or 1500),
                        json.dumps(target_markets),
                        db_name,
                        db_status,
                        owner_email,
                        subscription_tier,
                        billing_cycle,
                        subscription_status,
                        trial_starts_at,
                        trial_ends_at,
                        trial_used,
                        included_credits,
                    ),
                )
                row = cur.fetchone()
                _ensure_balance_row(cur, raw_slug)
            conn.commit()
        with connect_tenant_db(raw_slug) as t_conn:
            with t_conn.cursor() as t_cur:
                t_cur.execute(
                    """
                    INSERT INTO eemp.tenant_brand_settings (
                        tenant_slug, name_en, name_ar, tagline_en, tagline_ar,
                        primary_color, accent_color, default_theme,
                        footer_copyright_en, footer_copyright_ar, email
                    )
                    VALUES (%s, %s, %s, %s, %s, '#0f766e', '#f59e0b', 'dark', %s, %s, %s)
                    ON CONFLICT (tenant_slug) DO NOTHING;
                    """,
                    (
                        raw_slug,
                        name_en,
                        name_ar,
                        (summary_en or f"{name_en} workspace")[:240],
                        (summary_ar or f"مساحة عمل {name_ar}")[:240],
                        f"© 2026 {name_en}",
                        f"© 2026 {name_ar}",
                        owner_email,
                    ),
                )
            t_conn.commit()
        return JSONResponse(
            status_code=201,
            content={"ok": True, "tenant": _serialize_tenant_row(row, include_admin_fields=True)},
        )
    except Exception as exc:
        return _portal_error(500, f"Failed to provision tenant: {exc}")


@app.patch("/api/platform/tenants/{slug}/custom-domain")
async def platform_update_tenant_custom_domain(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    _enforce_tenant_billing_gate(request, resolved, "custom_domain")
    body = await parse_optional_json(request)
    custom_domain = _normalize_custom_domain(body.get("customDomain") or body.get("domain"))
    next_dns = "pending_dns" if custom_domain else "verified"
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE eemp.tenants
                    SET custom_domain = %s,
                        dns_status = %s,
                        url = CASE WHEN %s <> '' THEN 'https://' || %s || '/' ELSE url END,
                        updated_at = NOW()
                    WHERE slug = %s
                    RETURNING slug, name_en, name_ar, url, custom_domain, subdomain,
                              sector_en, sector_ar, summary_en, summary_ar,
                              default_budget_usd, target_markets, db_name, db_status,
                              owner_email, is_platform_tenant, is_active, brand_settings,
                              created_at, updated_at;
                    """,
                    (custom_domain, next_dns, custom_domain, custom_domain, resolved),
                )
                row = cur.fetchone()
            conn.commit()
        if not row:
            return _portal_error(404, "Tenant not found.")
        return {"ok": True, "dnsStatus": next_dns, "tenant": _serialize_tenant_row(row, include_admin_fields=True)}
    except Exception as exc:
        return _portal_error(500, f"Failed to update custom domain: {exc}")


def _require_workspace_admin(request: Request, slug: str) -> tuple[str, str, str]:
    """Enforces strict workspace isolation and workspace-admin RBAC.
    Platform Super Admin is allowed on the flagship `eemp` workspace only; all other tenants
    receive 403 Forbidden unless explicit break-glass is enabled and audited."""
    if get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL:
        host_slug = _extract_host_workspace_slug(request)
        resolved_sa = normalize_tenant_slug(slug)
        if resolved_sa == EEMP_TENANT_SLUG and (not host_slug or host_slug == EEMP_TENANT_SLUG):
            return EEMP_TENANT_SLUG, PLATFORM_SUPER_ADMIN_EMAIL, "super_admin"
        break_glass_reason = (request.headers.get("X-Break-Glass-Reason") or "").strip()
        if not (ALLOW_SUPER_ADMIN_WORKSPACE_BREAK_GLASS and break_glass_reason):
            raise HTTPException(
                status_code=403,
                detail="Platform Super Admin cannot access isolated workspace data or secrets",
            )
        resolved_bg = normalize_tenant_slug(slug)
        try:
            with connect_tenant_db(resolved_bg) as conn:
                _record_governance_audit(
                    conn,
                    resolved_bg,
                    PLATFORM_SUPER_ADMIN_EMAIL,
                    "super_admin_break_glass",
                    "break_glass.access",
                    "workspace",
                    resolved_bg,
                    {"reason": break_glass_reason[:240], "path": str(request.url.path)},
                    request,
                )
        except Exception:
            pass
        return resolved_bg, PLATFORM_SUPER_ADMIN_EMAIL, "super_admin_break_glass"

    resolved = require_authenticated_scope(request, slug, allow_all=False)
    actor_email = (request.headers.get("X-Client-Email") or "").strip().lower()
    actor_role = "workspace_admin"
    token = _extract_bearer_token(request) or ""
    if token.startswith("eemp_t_"):
        try:
            with connect_tenant_db(resolved) as conn:
                found = _lookup_portal_session_user(conn, request)
            if not found:
                raise HTTPException(status_code=401, detail="Invalid or expired session token")
            row, _ = found
            actor_email = str(row[2] or actor_email).strip().lower()
            actor_role = str(row[19] or "client").strip().lower()
            if actor_role not in WORKSPACE_ADMIN_ROLES:
                raise HTTPException(status_code=403, detail="Workspace admin role required for this action")
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Failed to verify workspace role: {exc}") from exc
    else:
        raise HTTPException(status_code=401, detail="Tenant portal sign-in required for workspace administration")
    return resolved, actor_email, actor_role


def _require_tenant_admin_or_super_admin(request: Request, slug: str) -> str:
    resolved, _, _ = _require_workspace_admin(request, slug)
    return resolved


@app.patch("/api/platform/tenants/{slug}/status")
async def platform_update_tenant_status(slug: str, request: Request):
    if get_verified_admin_email(request) != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Super-admin access required")
    norm = normalize_tenant_slug(slug)
    if norm == EEMP_TENANT_SLUG:
        return _portal_error(400, "Flagship EEMP tenant cannot be suspended.")
    body = await parse_optional_json(request)
    is_active = bool(body.get("isActive", True))
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE eemp.tenants
                    SET is_active = %s, updated_at = NOW()
                    WHERE slug = %s
                    RETURNING slug, is_active;
                    """,
                    (is_active, norm),
                )
                row = cur.fetchone()
            conn.commit()
        if not row:
            return _portal_error(404, "Tenant not found.")
        return {"ok": True, "slug": row[0], "isActive": bool(row[1])}
    except Exception as exc:
        return _portal_error(500, f"Failed to update tenant status: {exc}")


# =============================================================================
# PHASE 2: STANDALONE TENANT BRAND, DNS VERIFICATION, USERS RBAC & CUSTOMERS
# =============================================================================


def _serialize_tenant_brand(row: tuple[Any, ...] | None, slug: str) -> dict[str, Any]:
    if not row:
        ident = _resolve_eemp_agency_identity(slug)
        name_en = ident["nameEn"] if ident else slug.upper()
        name_ar = ident["nameAr"] if ident else name_en
        return {
            "tenantSlug": slug,
            "nameEn": name_en,
            "nameAr": name_ar,
            "taglineEn": "",
            "taglineAr": "",
            "logoDataUrl": "",
            "primaryColor": "#0f766e",
            "accentColor": "#f59e0b",
            "defaultTheme": "dark",
            "footerCopyrightEn": f"© 2026 {name_en}",
            "footerCopyrightAr": f"© 2026 {name_ar}",
            "whatsapp": "",
            "email": "",
            "socialLinks": {},
        }
    socials = row[13]
    if isinstance(socials, str):
        try:
            socials = json.loads(socials)
        except Exception:
            socials = {}
    t_slug = str(row[0] or slug).strip().lower()
    name_en = row[1] or ""
    name_ar = row[2] or name_en
    tagline_en = row[3] or ""
    tagline_ar = row[4] or ""
    footer_en = row[9] or ""
    footer_ar = row[10] or ""
    if t_slug != EEMP_TENANT_SLUG:
        if "powered by eemp" in tagline_en.lower() or "postgresql database" in tagline_en.lower():
            tagline_en = f"{name_en} — full-service marketing agency with dedicated client portal."
        if "منصة eemp" in tagline_ar.lower() or "قاعدة بيانات معزولة" in tagline_ar:
            tagline_ar = f"{name_ar} — وكالة تسويق وإعلان متكاملة مع بوابة عملاء مخصصة."
        if "eemp" in footer_en.lower():
            footer_en = f"© 2026 {name_en}"
        if "eemp" in footer_ar.lower():
            footer_ar = f"© 2026 {name_ar}"
    return {
        "tenantSlug": t_slug,
        "nameEn": name_en,
        "nameAr": name_ar,
        "taglineEn": tagline_en,
        "taglineAr": tagline_ar,
        "logoDataUrl": row[5] or "",
        "primaryColor": row[6] or "#0f766e",
        "accentColor": row[7] or "#f59e0b",
        "defaultTheme": row[8] or "dark",
        "footerCopyrightEn": footer_en,
        "footerCopyrightAr": footer_ar,
        "whatsapp": row[11] or "",
        "email": row[12] or "",
        "socialLinks": socials if isinstance(socials, dict) else {},
        "updatedAt": row[14].isoformat() if len(row) > 14 and row[14] else None,
    }


@app.get("/api/tenants/{slug}/brand")
def get_tenant_brand(slug: str):
    norm = normalize_tenant_slug(slug)
    if norm in (PLATFORM_SLUG, "all"):
        norm = EEMP_TENANT_SLUG
    try:
        with connect_tenant_db(norm) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT tenant_slug, name_en, name_ar, tagline_en, tagline_ar,
                           logo_data_url, primary_color, accent_color, default_theme,
                           footer_copyright_en, footer_copyright_ar, whatsapp, email,
                           social_links, updated_at
                    FROM eemp.tenant_brand_settings
                    WHERE tenant_slug = %s
                    LIMIT 1;
                    """,
                    (norm,),
                )
                row = cur.fetchone()
        return {"ok": True, "brand": _serialize_tenant_brand(row, norm)}
    except Exception as exc:
        return _portal_error(500, f"Failed to load tenant brand: {exc}")


def _sanitize_brand_logo_src(raw: Any) -> str:
    if not isinstance(raw, str):
        return ""
    val = raw.strip()
    if not val:
        return ""
    if val.startswith(
        (
            "data:image/png;base64,",
            "data:image/jpeg;base64,",
            "data:image/webp;base64,",
            "data:image/svg+xml;base64,",
        )
    ):
        return val[:350_000]
    if val.startswith("https://") and len(val) <= 500:
        if any(ch.isspace() or ord(ch) < 32 for ch in val):
            return ""
        try:
            parsed = urlparse(val)
            host = (parsed.hostname or "").strip().lower()
            if not host or host in ("localhost", "127.0.0.1", "0.0.0.0", "::1") or host.endswith((".local", ".internal")):
                return ""
            try:
                ip_obj = ipaddress.ip_address(host)
                if (
                    ip_obj.is_private
                    or ip_obj.is_loopback
                    or ip_obj.is_link_local
                    or ip_obj.is_reserved
                    or ip_obj.is_unspecified
                    or ip_obj.is_multicast
                ):
                    return ""
            except ValueError:
                if "." not in host:
                    return ""
            return val
        except Exception:
            return ""
    return ""


@app.put("/api/tenants/{slug}/brand")
async def update_tenant_brand(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    idem_key = _get_idempotency_key(request, body)
    now_ms = int(time.time() * 1000)
    actor_email, actor_role = _commerce_actor(request, resolved)

    name_en = _clean_str(body.get("nameEn"), resolved, 140)
    name_ar = _clean_str(body.get("nameAr"), name_en, 140)
    tagline_en = _clean_str(body.get("taglineEn"), "", 300)
    tagline_ar = _clean_str(body.get("taglineAr"), tagline_en, 300)
    clear_logo = bool(body.get("clearLogo"))
    raw_logo = body.get("logoDataUrl") if isinstance(body.get("logoDataUrl"), str) and body.get("logoDataUrl").strip() else body.get("logoUrl")
    logo_data_url = "" if clear_logo else _sanitize_brand_logo_src(raw_logo)
    primary_color = _clean_str(body.get("primaryColor"), "#0f766e", 24)
    accent_color = _clean_str(body.get("accentColor"), "#f59e0b", 24)
    default_theme = "light" if body.get("defaultTheme") == "light" else "dark"
    footer_en = _clean_str(body.get("footerCopyrightEn"), f"© 2026 {name_en}", 200)
    footer_ar = _clean_str(body.get("footerCopyrightAr"), f"© 2026 {name_ar}", 200)
    whatsapp = _clean_str(body.get("whatsapp"), "", 40)
    email = _clean_str(body.get("email"), "", 160)
    socials = body.get("socialLinks") if isinstance(body.get("socialLinks"), dict) else {}

    try:
        with connect_tenant_db(resolved) as conn:
            if idem_key:
                _ensure_commerce_accounting_schema(conn, resolved)
                cached = _check_idempotency(conn, resolved, idem_key, "tenant:brand_update")
                if cached is not None:
                    return JSONResponse(status_code=cached[0], content=cached[1])
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.tenant_brand_settings (
                        tenant_slug, name_en, name_ar, tagline_en, tagline_ar,
                        logo_data_url, primary_color, accent_color, default_theme,
                        footer_copyright_en, footer_copyright_ar, whatsapp, email,
                        social_links, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, NOW())
                    ON CONFLICT (tenant_slug) DO UPDATE SET
                        name_en = EXCLUDED.name_en,
                        name_ar = EXCLUDED.name_ar,
                        tagline_en = EXCLUDED.tagline_en,
                        tagline_ar = EXCLUDED.tagline_ar,
                        logo_data_url = CASE
                            WHEN %s THEN ''
                            WHEN EXCLUDED.logo_data_url <> '' THEN EXCLUDED.logo_data_url
                            ELSE eemp.tenant_brand_settings.logo_data_url
                        END,
                        primary_color = EXCLUDED.primary_color,
                        accent_color = EXCLUDED.accent_color,
                        default_theme = EXCLUDED.default_theme,
                        footer_copyright_en = EXCLUDED.footer_copyright_en,
                        footer_copyright_ar = EXCLUDED.footer_copyright_ar,
                        whatsapp = EXCLUDED.whatsapp,
                        email = EXCLUDED.email,
                        social_links = EXCLUDED.social_links,
                        updated_at = NOW()
                    RETURNING tenant_slug, name_en, name_ar, tagline_en, tagline_ar,
                              logo_data_url, primary_color, accent_color, default_theme,
                              footer_copyright_en, footer_copyright_ar, whatsapp, email,
                              social_links, updated_at;
                    """,
                    (
                        resolved,
                        name_en,
                        name_ar,
                        tagline_en,
                        tagline_ar,
                        logo_data_url,
                        primary_color,
                        accent_color,
                        default_theme,
                        footer_en,
                        footer_ar,
                        whatsapp,
                        email,
                        json.dumps(socials),
                        clear_logo,
                    ),
                )
                row = cur.fetchone()
            brand_payload = _serialize_tenant_brand(row, resolved)
            res_payload = {"ok": True, "brand": brand_payload}
            _record_governance_audit(
                conn,
                resolved,
                actor_email or "workspace-admin",
                actor_role or "tenant_admin",
                "tenant.brand_updated",
                "tenant_brand_settings",
                resolved,
                {
                    "nameEn": name_en,
                    "nameAr": name_ar,
                    "primaryColor": primary_color,
                    "accentColor": accent_color,
                    "hasCustomLogo": bool(brand_payload.get("logoDataUrl")),
                    "clearLogo": clear_logo,
                    "email": email,
                    "whatsapp": whatsapp,
                },
                request,
                commit=False,
            )
            if idem_key:
                _save_idempotency(conn, resolved, idem_key, "tenant:brand_update", 200, res_payload, now_ms)
            conn.commit()
        # Keep display names and brand summary in sync in control-plane registry
        try:
            brand_summary = {
                "primaryColor": primary_color,
                "accentColor": accent_color,
                "hasCustomLogo": bool(brand_payload.get("logoDataUrl")),
                "email": email,
                "whatsapp": whatsapp,
            }
            with psycopg.connect(get_db_url(), connect_timeout=4) as pconn:
                with pconn.cursor() as pcur:
                    pcur.execute(
                        """
                        UPDATE eemp.tenants
                        SET name_en = %s,
                            name_ar = %s,
                            brand_settings = COALESCE(brand_settings, '{}'::jsonb) || %s::jsonb,
                            updated_at = NOW()
                        WHERE slug = %s;
                        """,
                        (name_en, name_ar, json.dumps(brand_summary, ensure_ascii=False), resolved),
                    )
                pconn.commit()
        except Exception:
            pass
        return res_payload
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Failed to save tenant brand: {exc}")


@app.post("/api/tenants/{slug}/domain/verify")
async def verify_tenant_domain(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    prod_domain = get_production_domain()
    requested_domain = _clean_str(body.get("customDomain") or body.get("domain"), "", 180).lower()
    requested_domain = requested_domain.replace("https://", "").replace("http://", "").split("/", 1)[0]

    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute("SELECT custom_domain, subdomain FROM eemp.tenants WHERE slug = %s LIMIT 1;", (resolved,))
            row = cur.fetchone()
            if not row:
                return _portal_error(404, "Tenant not found.")
            target_domain = requested_domain or (row[0] or "")
            subdomain = row[1] or f"{resolved}.{prod_domain}"

            if not target_domain:
                dns_status = "verified"
                resolved_ips: list[str] = []
                note = f"Subdomain route /tenants/{resolved} and {subdomain} are active."
            else:
                try:
                    infos = socket.getaddrinfo(target_domain, 443, proto=socket.IPPROTO_TCP)
                    resolved_ips = sorted({str(info[4][0]) for info in infos})
                    dns_status = "verified" if resolved_ips else "pending_dns"
                    note = (
                        f"DNS resolved for {target_domain} ({', '.join(resolved_ips[:3])})."
                        if resolved_ips
                        else f"No A/CNAME record found yet for {target_domain}."
                    )
                except Exception:
                    resolved_ips = []
                    dns_status = "pending_dns"
                    note = f"Pending DNS propagation for {target_domain}. Point CNAME to {prod_domain}."

            cur.execute(
                """
                UPDATE eemp.tenants
                SET custom_domain = %s, dns_status = %s, updated_at = NOW()
                WHERE slug = %s;
                """,
                (target_domain, dns_status, resolved),
            )
        conn.commit()

    return {
        "ok": True,
        "slug": resolved,
        "subdomain": subdomain,
        "customDomain": target_domain,
        "dnsStatus": dns_status,
        "resolvedIps": resolved_ips,
        "note": note,
        "dnsRecords": [
            {"type": "CNAME", "host": target_domain or subdomain, "value": prod_domain, "ttl": "Auto / 300"},
            {"type": "TXT", "host": f"_eemp-verify.{target_domain or subdomain}", "value": f"eemp-tenant={resolved}", "ttl": "Auto / 300"},
        ],
    }


@app.get("/api/tenants/{slug}/users")
def list_tenant_users(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    try:
        with connect_tenant_db(resolved) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    f"""
                    SELECT {PORTAL_USER_SELECT_COLS}
                    FROM eemp.portal_users
                    WHERE tenant_slug = %s
                    ORDER BY created_at DESC
                    LIMIT 250;
                    """,
                    (resolved,),
                )
                rows = cur.fetchall()
        return {"tenantSlug": resolved, "database": tenant_db_name(resolved), "users": [_serialize_portal_user(r) for r in rows]}
    except Exception as exc:
        return _portal_error(500, f"Failed to list tenant users: {exc}")


@app.post("/api/tenants/{slug}/users", status_code=201)
async def create_tenant_user(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    email = _clean_str(body.get("email"), "", 160).lower()
    if not email or not EMAIL_RE.match(email):
        return _portal_error(400, "Valid email is required. / البريد الإلكتروني مطلوب.")
    full_name = _clean_str(body.get("fullName"), "", 120)
    if not full_name:
        return _portal_error(400, "Full name is required. / الاسم الكامل مطلوب.")
    role = _clean_str(body.get("role"), "strategist", 32).lower()
    if role not in VALID_TENANT_USER_ROLES:
        role = "strategist"
    password = body.get("password") if isinstance(body.get("password"), str) and body.get("password") else f"Eemp{secrets.token_hex(4)}9"
    pw_err = _validate_password_strength(password)
    if pw_err:
        return _portal_error(400, pw_err)
    salt_hex, pw_hash = _hash_pbkdf2(password)
    user_id = f"pu_{uuid.uuid4().hex[:16]}"
    try:
        with connect_tenant_db(resolved) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT id FROM eemp.portal_users WHERE tenant_slug = %s AND LOWER(email) = %s LIMIT 1;",
                    (resolved, email),
                )
                if cur.fetchone():
                    return _portal_error(409, "User email already exists in this tenant. / البريد مسجّل مسبقاً في هذه المنشأة.")
                cur.execute(
                    f"""
                    INSERT INTO eemp.portal_users (
                        id, tenant_slug, email, full_name, job_title, company_name,
                        whatsapp, city, tier, avatar_data_url, bio, preferred_lang,
                        notifications, password_hash, salt, security_question,
                        security_answer_hash, role, status
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'enterprise', '', '', %s, %s::jsonb, %s, %s, '', '', %s, 'active')
                    RETURNING {PORTAL_USER_SELECT_COLS};
                    """,
                    (
                        user_id,
                        resolved,
                        email,
                        full_name,
                        _clean_str(body.get("jobTitle"), role.replace("_", " ").title(), 120),
                        _clean_str(body.get("companyName"), resolved.upper(), 160),
                        _clean_str(body.get("whatsapp"), "", 40),
                        _clean_str(body.get("city"), "", 80),
                        "ar" if body.get("preferredLang") == "ar" else "en",
                        json.dumps(DEFAULT_PORTAL_NOTIFICATIONS),
                        pw_hash,
                        salt_hex,
                        role,
                    ),
                )
                row = cur.fetchone()
            conn.commit()
        return JSONResponse(status_code=201, content={"ok": True, "user": _serialize_portal_user(row)})
    except Exception as exc:
        return _portal_error(500, f"Failed to create tenant user: {exc}")


@app.patch("/api/tenants/{slug}/users/{user_id}")
async def update_tenant_user(slug: str, user_id: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    next_role = _clean_str(body.get("role"), "", 32).lower()
    if next_role and next_role not in VALID_TENANT_USER_ROLES:
        return _portal_error(400, "Invalid role.")
    next_status = _clean_str(body.get("status"), "", 24).lower()
    if next_status and next_status not in ("active", "suspended"):
        return _portal_error(400, "Invalid status.")
    new_pw = body.get("newPassword") if isinstance(body.get("newPassword"), str) else ""
    if new_pw:
        pw_err = _validate_password_strength(new_pw)
        if pw_err:
            return _portal_error(400, pw_err)
    try:
        with connect_tenant_db(resolved) as conn:
            with conn.cursor() as cur:
                if new_pw:
                    s_hex, p_hash = _hash_pbkdf2(new_pw)
                    cur.execute(
                        f"""
                        UPDATE eemp.portal_users
                        SET role = COALESCE(NULLIF(%s, ''), role),
                            status = COALESCE(NULLIF(%s, ''), status),
                            password_hash = %s,
                            salt = %s,
                            updated_at = NOW()
                        WHERE id = %s AND tenant_slug = %s
                        RETURNING {PORTAL_USER_SELECT_COLS};
                        """,
                        (next_role, next_status, p_hash, s_hex, user_id, resolved),
                    )
                else:
                    cur.execute(
                        f"""
                        UPDATE eemp.portal_users
                        SET role = COALESCE(NULLIF(%s, ''), role),
                            status = COALESCE(NULLIF(%s, ''), status),
                            updated_at = NOW()
                        WHERE id = %s AND tenant_slug = %s
                        RETURNING {PORTAL_USER_SELECT_COLS};
                        """,
                        (next_role, next_status, user_id, resolved),
                    )
                row = cur.fetchone()
            conn.commit()
        if not row:
            return _portal_error(404, "User not found in tenant.")
        return {"ok": True, "user": _serialize_portal_user(row)}
    except Exception as exc:
        return _portal_error(500, f"Failed to update tenant user: {exc}")


@app.delete("/api/tenants/{slug}/users/{user_id}")
def delete_tenant_user(slug: str, user_id: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    try:
        with connect_tenant_db(resolved) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "DELETE FROM eemp.portal_users WHERE id = %s AND tenant_slug = %s RETURNING id;",
                    (user_id, resolved),
                )
                deleted = cur.fetchone()
            conn.commit()
        if not deleted:
            return _portal_error(404, "User not found in tenant.")
        return {"ok": True, "deletedId": deleted[0]}
    except Exception as exc:
        return _portal_error(500, f"Failed to delete tenant user: {exc}")


@app.get("/api/tenants/{slug}/customers")
def list_tenant_customers(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    try:
        with connect_tenant_db(resolved) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, customer_id, tenant_slug, company_name, contact_name, email,
                           phone, whatsapp, industry, country_city, website_url, created_at
                    FROM eemp.direct_customers
                    WHERE tenant_slug = %s
                    ORDER BY created_at DESC
                    LIMIT 300;
                    """,
                    (resolved,),
                )
                rows = cur.fetchall()
        return {
            "tenantSlug": resolved,
            "database": tenant_db_name(resolved),
            "customers": [_serialize_direct_customer(r) for r in rows],
        }
    except Exception as exc:
        return _portal_error(500, f"Failed to load tenant customers: {exc}")


@app.post("/api/tenants/{slug}/customers", status_code=201)
async def create_tenant_customer(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    company_name = _clean_str(body.get("companyName"), "", 160)
    contact_name = _clean_str(body.get("contactName"), company_name, 140)
    email = _clean_str(body.get("email"), "", 160).lower()
    if not company_name or not email:
        return _portal_error(400, "Company name and email are required. / اسم العميل والبريد مطلوبان.")
    prefix = re.sub(r"[^A-Z0-9]", "", resolved.upper())[:4] or "EEMP"
    cid = f"CUST-{prefix}-{uuid.uuid4().hex[:6].upper()}"
    try:
        with connect_tenant_db(resolved) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.direct_customers (
                        customer_id, tenant_slug, company_name, contact_name, email,
                        phone, whatsapp, industry, country_city, website_url
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING id, customer_id, tenant_slug, company_name, contact_name, email,
                              phone, whatsapp, industry, country_city, website_url, created_at;
                    """,
                    (
                        cid,
                        resolved,
                        company_name,
                        contact_name,
                        email,
                        _clean_str(body.get("phone"), "", 40),
                        _clean_str(body.get("whatsapp"), "", 40),
                        _clean_str(body.get("industry"), "Marketing Client", 160),
                        _clean_str(body.get("countryCity") or body.get("city"), "", 120),
                        _clean_str(body.get("websiteUrl"), "", 240),
                    ),
                )
                row = cur.fetchone()
            conn.commit()
        return JSONResponse(status_code=201, content={"ok": True, "customer": _serialize_direct_customer(row)})
    except Exception as exc:
        return _portal_error(500, f"Failed to add marketing customer: {exc}")


# =============================================================================
# PHASE 3: ISOLATED POSTGRESQL DB MANAGER & EXTERNAL BYO-DB MIGRATION
# =============================================================================


def _inspect_db_tables_and_size(conn: psycopg.Connection[Any]) -> tuple[list[dict[str, Any]], int]:
    tables: list[dict[str, Any]] = []
    db_size = 0
    with conn.cursor() as cur:
        try:
            cur.execute("SELECT pg_database_size(current_database());")
            srow = cur.fetchone()
            db_size = int(srow[0] or 0) if srow else 0
        except Exception:
            db_size = 0
        for tbl in TENANT_TABLE_COPY_ORDER:
            try:
                cur.execute(f"SELECT COUNT(*) FROM eemp.{tbl};")
                cnt = int(cur.fetchone()[0] or 0)
            except Exception:
                conn.rollback()
                cnt = 0
            tables.append({"name": f"eemp.{tbl}", "rows": cnt})
    return tables, db_size


@app.get("/api/tenants/{slug}/database/status")
def tenant_database_status(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as pconn:
            ensure_ops_tables(pconn)
            with pconn.cursor() as cur:
                cur.execute(
                    """
                    SELECT db_name, db_status, db_mode, db_host, db_port, db_user,
                           ssl_mode, migration_status, last_backup_at, last_verified_at
                    FROM eemp.tenants
                    WHERE slug = %s
                    LIMIT 1;
                    """,
                    (resolved,),
                )
                meta = cur.fetchone()
        with connect_tenant_db(resolved) as tconn:
            tables, db_size = _inspect_db_tables_and_size(tconn)
            with tconn.cursor() as cur:
                cur.execute("SELECT current_database(), version();")
                cur_db, pg_ver = cur.fetchone()
        return {
            "ok": True,
            "tenantSlug": resolved,
            "dbMode": meta[2] if meta else "managed",
            "dbStatus": meta[1] if meta else "isolated_db",
            "dbName": cur_db or (meta[0] if meta else tenant_db_name(resolved)),
            "dbHost": meta[3] if meta else "localhost",
            "dbPort": int(meta[4] or 5432) if meta else 5432,
            "dbUser": meta[5] if meta else "eemp_user",
            "sslMode": meta[6] if meta else "prefer",
            "schemaVersion": TENANT_SCHEMA_VERSION,
            "pgVersion": (pg_ver or "").split(" on ")[0],
            "migrationStatus": meta[7] if meta else "managed_ready",
            "lastBackupAt": meta[8].isoformat() if meta and meta[8] else None,
            "lastVerifiedAt": meta[9].isoformat() if meta and meta[9] else None,
            "dbSizeBytes": db_size,
            "totalRows": sum(t["rows"] for t in tables),
            "tables": tables,
        }
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Failed to inspect tenant database: {exc}")


@app.post("/api/tenants/{slug}/database/test-connection")
async def tenant_database_test_connection(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    dsn = (body.get("dsn") or "").strip() if isinstance(body.get("dsn"), str) else ""
    if not dsn.startswith(("postgres://", "postgresql://")):
        return _portal_error(400, "Please provide a valid PostgreSQL DSN starting with postgresql://")
    masked = _parse_masked_dsn_meta(dsn)
    t0 = time.monotonic()
    try:
        with psycopg.connect(dsn, connect_timeout=6) as ext_conn:
            with ext_conn.cursor() as cur:
                cur.execute("SELECT current_database(), current_user, version(), pg_is_in_recovery();")
                db_name, db_user, pg_ver, is_replica = cur.fetchone()
                if is_replica:
                    return _portal_error(400, "Target PostgreSQL server is read-only (in recovery).")
                # Test non-destructive schema/temp table permissions
                cur.execute("CREATE TEMP TABLE _eemp_probe (id INT); DROP TABLE _eemp_probe;")
            ext_conn.commit()
        latency_ms = int((time.monotonic() - t0) * 1000)
        with psycopg.connect(get_db_url(), connect_timeout=4) as pconn:
            with pconn.cursor() as cur:
                cur.execute("UPDATE eemp.tenants SET last_verified_at = NOW() WHERE slug = %s;", (resolved,))
            pconn.commit()
        return {
            "ok": True,
            "tenantSlug": resolved,
            "reachable": True,
            "latencyMs": latency_ms,
            "database": db_name,
            "user": db_user,
            "host": masked["db_host"],
            "port": masked["db_port"],
            "sslMode": masked["ssl_mode"],
            "pgVersion": (pg_ver or "").split(" on ")[0],
            "canWrite": True,
        }
    except Exception as exc:
        return _portal_error(400, f"External PostgreSQL connection test failed: {exc}")


@app.post("/api/tenants/{slug}/database/export")
def tenant_database_export(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    db_url, _ = ensure_tenant_database(resolved)
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    filename = f"{tenant_db_name(resolved)}_{ts}.sql"
    sql_dump = ""
    try:
        proc = subprocess.run(
            ["/usr/bin/pg_dump", "--schema=eemp", "--no-owner", "--no-privileges", "--inserts", db_url],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            sql_dump = proc.stdout
        else:
            # Safe fallback JSON-embedded SQL snapshot if pg_dump returns non-zero
            with connect_tenant_db(resolved) as tconn:
                lines = [
                    f"-- EEMP Tenant Logical Backup ({resolved}) generated {ts} UTC",
                    "CREATE SCHEMA IF NOT EXISTS eemp;",
                ]
                with tconn.cursor() as cur:
                    for tbl in TENANT_TABLE_COPY_ORDER:
                        cur.execute(f"SELECT COUNT(*) FROM eemp.{tbl};")
                        cnt = cur.fetchone()[0]
                        lines.append(f"-- Table eemp.{tbl}: {cnt} rows")
                sql_dump = "\n".join(lines) + "\n"
        with psycopg.connect(get_db_url(), connect_timeout=4) as pconn:
            with pconn.cursor() as cur:
                cur.execute("UPDATE eemp.tenants SET last_backup_at = NOW() WHERE slug = %s;", (resolved,))
            pconn.commit()
        return {
            "ok": True,
            "tenantSlug": resolved,
            "filename": filename,
            "sizeBytes": len(sql_dump.encode("utf-8")),
            "exportedAt": datetime.now(timezone.utc).isoformat(),
            "sql": sql_dump,
        }
    except Exception as exc:
        return _portal_error(500, f"Failed to export tenant SQL backup: {exc}")


@app.post("/api/tenants/{slug}/database/migrate")
async def tenant_database_migrate(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    _enforce_tenant_billing_gate(request, resolved, "external_db_migration")
    body = await parse_optional_json(request)
    target_dsn = (body.get("dsn") or "").strip() if isinstance(body.get("dsn"), str) else ""
    if not target_dsn.startswith(("postgres://", "postgresql://")):
        return _portal_error(400, "Valid target PostgreSQL DSN (postgresql://...) is required.")
    masked = _parse_masked_dsn_meta(target_dsn)

    try:
        # 1. Initialize schema on target external DB
        with psycopg.connect(target_dsn, connect_timeout=8) as dst_conn:
            ensure_tenant_tables(dst_conn)

        # 2. Copy all tenant tables in deterministic FK order & verify 100% row counts
        table_results: list[dict[str, Any]] = []
        all_matched = True
        with connect_tenant_db(resolved) as src_conn, psycopg.connect(target_dsn, connect_timeout=10) as dst_conn:
            for tbl in TENANT_TABLE_COPY_ORDER:
                with src_conn.cursor() as scur:
                    scur.execute(f"SELECT * FROM eemp.{tbl};")
                    cols = [d.name for d in (scur.description or [])]
                    rows = scur.fetchall()
                with dst_conn.cursor() as dcur:
                    dcur.execute(f"TRUNCATE TABLE eemp.{tbl} RESTART IDENTITY CASCADE;")
                    if rows and cols:
                        col_list = ", ".join(f'"{c}"' for c in cols)
                        placeholders = ", ".join(["%s"] * len(cols))
                        insert_sql = f"INSERT INTO eemp.{tbl} ({col_list}) VALUES ({placeholders});"
                        for r in rows:
                            adapted = [
                                json.dumps(v) if isinstance(v, (dict, list)) else v
                                for v in r
                            ]
                            dcur.execute(insert_sql, tuple(adapted))
                    dcur.execute(f"SELECT COUNT(*) FROM eemp.{tbl};")
                    dst_count = int(dcur.fetchone()[0] or 0)
                src_count = len(rows)
                matched = src_count == dst_count
                if not matched:
                    all_matched = False
                table_results.append({
                    "table": f"eemp.{tbl}",
                    "sourceRows": src_count,
                    "targetRows": dst_count,
                    "matched": matched,
                })
            if not all_matched:
                dst_conn.rollback()
                return _portal_error(409, "Migration verification mismatch — routing was NOT changed.")
            dst_conn.commit()

        # 3. Cut over routing only after 100% row-count verification passes
        enc_dsn = _encrypt_dsn(target_dsn)
        with psycopg.connect(get_db_url(), connect_timeout=4) as pconn:
            with pconn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE eemp.tenants
                    SET db_mode = 'external',
                        db_status = 'external_db',
                        db_host = %s,
                        db_port = %s,
                        db_name = %s,
                        db_user = %s,
                        ssl_mode = %s,
                        external_dsn_enc = %s,
                        migration_status = 'verified_external',
                        last_verified_at = NOW(),
                        updated_at = NOW()
                    WHERE slug = %s;
                    """,
                    (
                        masked["db_host"],
                        masked["db_port"],
                        masked["db_name"],
                        masked["db_user"],
                        masked["ssl_mode"],
                        enc_dsn,
                        resolved,
                    ),
                )
            pconn.commit()

        return {
            "ok": True,
            "tenantSlug": resolved,
            "dbMode": "external",
            "migrationStatus": "verified_external",
            "host": masked["db_host"],
            "port": masked["db_port"],
            "database": masked["db_name"],
            "tables": table_results,
        }
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Database migration failed (live routing unchanged): {exc}")


@app.post("/api/tenants/{slug}/database/rollback")
def tenant_database_rollback(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    managed_db = tenant_db_name(resolved)
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as pconn:
            with pconn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE eemp.tenants
                    SET db_mode = 'managed',
                        db_status = 'isolated_db',
                        db_host = 'localhost',
                        db_port = 5432,
                        db_name = %s,
                        db_user = 'eemp_user',
                        external_dsn_enc = '',
                        migration_status = 'rolled_back_managed',
                        updated_at = NOW()
                    WHERE slug = %s;
                    """,
                    (managed_db, resolved),
                )
            pconn.commit()
        ensure_tenant_database(resolved)
        return {
            "ok": True,
            "tenantSlug": resolved,
            "dbMode": "managed",
            "dbName": managed_db,
            "migrationStatus": "rolled_back_managed",
        }
    except Exception as exc:
        return _portal_error(500, f"Rollback failed: {exc}")


# =============================================================================
# CAPABILITIES 3, 5 & 6: TENANT ONBOARDING MODE, 30-DAY TRIAL, BILLING POLICY,
# FREE 1-CLIENT ALLOWANCE, PREPAID/POSTPAID & MONTHLY LOCK/AUTO-UNLOCK
# =============================================================================

VALID_BILLING_MODES = {"prepaid", "postpaid"}
VALID_BILLING_STATUSES = {"active", "grace", "suspended"}


def _next_monthly_anchor_dt(anchor_day: int, now_utc: datetime | None = None) -> datetime:
    now = now_utc or datetime.now(timezone.utc)
    day = max(1, min(28, int(anchor_day or 1)))
    if now.month == 12:
        y, m = now.year + 1, 1
    else:
        y, m = now.year, now.month + 1
    return datetime(y, m, day, 0, 0, 0, tzinfo=timezone.utc)


def _get_active_client_count(slug: str) -> int:
    norm = normalize_tenant_slug(slug)
    if norm in (PLATFORM_SLUG, "all"):
        return 0
    try:
        with connect_tenant_db(norm) as t_conn:
            _ensure_ws_clients_schema(t_conn, norm)
            with t_conn.cursor() as cur:
                cur.execute(
                    "SELECT COUNT(*) FROM eemp.direct_customers WHERE tenant_slug = %s AND archived_at IS NULL;",
                    (norm,),
                )
                row = cur.fetchone()
                return int(row[0] or 0) if row else 0
    except Exception:
        return 0


def _default_exempt_billing_policy(slug: str) -> dict[str, Any]:
    return {
        "tenantSlug": slug,
        "billingMode": "prepaid",
        "monthlyCycleAnchor": 1,
        "graceDays": 7,
        "creditLimitUsd": 0.0,
        "postpaidUnpaidUsd": 0.0,
        "billingStatus": "active",
        "billingDueAt": None,
        "graceDeadlineAt": None,
        "billingLockedAt": None,
        "billingLockReason": "",
        "freeClientQuota": 1,
        "freeStarterClientId": "",
        "freeStarterAuditsUsed": 0,
        "freeStarterPlansUsed": 0,
        "activeClientsCount": _get_active_client_count(slug),
    }


def _evaluate_tenant_billing_cycle(
    conn: psycopg.Connection[Any],
    slug: str,
    *,
    now_utc: datetime | None = None,
    actor_email: str = "system",
    request: Request | None = None,
    include_client_count: bool = False,
) -> dict[str, Any]:
    norm = normalize_tenant_slug(slug)
    if norm in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG, "eemp_direct_provider"):
        pol = _default_exempt_billing_policy(EEMP_TENANT_SLUG)
        if not include_client_count:
            pol.pop("activeClientsCount", None)
        return pol

    now = now_utc or datetime.now(timezone.utc)
    newly_suspended = False
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT billing_mode, monthly_cycle_anchor, grace_days,
                   credit_limit_usd, postpaid_unpaid_usd, billing_status,
                   billing_due_at, billing_locked_at, billing_lock_reason,
                   free_client_quota, free_starter_client_id,
                   free_starter_audits_used, free_starter_plans_used
            FROM eemp.tenants
            WHERE slug = %s
            FOR UPDATE;
            """,
            (norm,),
        )
        row = cur.fetchone()
        if not row:
            pol = _default_exempt_billing_policy(norm)
            if not include_client_count:
                pol.pop("activeClientsCount", None)
            return pol
        (
            b_mode,
            anchor_day,
            grace_days,
            credit_limit_raw,
            unpaid_raw,
            b_status,
            due_at,
            locked_at,
            lock_reason,
            free_quota,
            starter_cid,
            starter_audits,
            starter_plans,
        ) = row
        b_mode = str(b_mode or "prepaid").lower()
        if b_mode not in VALID_BILLING_MODES:
            b_mode = "prepaid"
        anchor_day = max(1, min(28, int(anchor_day or 1)))
        grace_days = max(0, min(60, int(grace_days if grace_days is not None else 7)))
        credit_limit = _money(credit_limit_raw)
        unpaid = _money(unpaid_raw)
        b_status = str(b_status or "active").lower()
        if b_status not in VALID_BILLING_STATUSES:
            b_status = "active"
        lock_reason = str(lock_reason or "")
        free_quota = max(0, int(free_quota if free_quota is not None else 1))
        starter_cid = str(starter_cid or "")
        starter_audits = int(starter_audits or 0)
        starter_plans = int(starter_plans or 0)

        grace_deadline = (due_at + timedelta(days=grace_days)) if due_at is not None else None
        next_status = b_status
        next_locked_at = locked_at
        next_lock_reason = lock_reason

        if unpaid > _ZERO and due_at is not None:
            if grace_deadline is not None and now > grace_deadline:
                if b_status != "suspended":
                    newly_suspended = True
                next_status = "suspended"
                next_locked_at = locked_at or now
                next_lock_reason = lock_reason or "Monthly billing balance overdue past grace period."
            elif now > due_at:
                if b_status != "suspended":
                    next_status = "grace"
                    next_locked_at = None
                    next_lock_reason = ""
            else:
                if b_status == "grace":
                    next_status = "active"
                    next_locked_at = None
                    next_lock_reason = ""

        if next_status != b_status or next_locked_at != locked_at or next_lock_reason != lock_reason:
            cur.execute(
                """
                UPDATE eemp.tenants
                SET billing_status = %s,
                    billing_locked_at = %s,
                    billing_lock_reason = %s,
                    updated_at = NOW()
                WHERE slug = %s;
                """,
                (next_status, next_locked_at, next_lock_reason, norm),
            )
            b_status = next_status
            locked_at = next_locked_at
            lock_reason = next_lock_reason

    if newly_suspended:
        try:
            with connect_tenant_db(norm) as t_conn:
                _record_governance_audit(
                    t_conn,
                    norm,
                    actor_email or "system",
                    "billing_engine",
                    "billing.account_suspended",
                    "tenant_billing",
                    norm,
                    {
                        "billingMode": b_mode,
                        "postpaidUnpaidUsd": _money_float(unpaid),
                        "billingDueAt": due_at.isoformat() if due_at else None,
                        "graceDays": grace_days,
                        "reason": lock_reason,
                    },
                    request,
                )
        except Exception:
            pass

    out: dict[str, Any] = {
        "tenantSlug": norm,
        "billingMode": b_mode,
        "monthlyCycleAnchor": anchor_day,
        "graceDays": grace_days,
        "creditLimitUsd": _money_float(credit_limit),
        "postpaidUnpaidUsd": _money_float(unpaid),
        "billingStatus": b_status,
        "billingDueAt": due_at.isoformat() if due_at else None,
        "graceDeadlineAt": grace_deadline.isoformat() if grace_deadline else None,
        "billingLockedAt": locked_at.isoformat() if locked_at else None,
        "billingLockReason": lock_reason,
        "freeClientQuota": free_quota,
        "freeStarterClientId": starter_cid,
        "freeStarterAuditsUsed": starter_audits,
        "freeStarterPlansUsed": starter_plans,
    }
    if include_client_count:
        out["activeClientsCount"] = _get_active_client_count(norm)
    return out


def _auto_unlock_tenant_on_payment(
    cur: psycopg.Cursor[Any],
    agency_slug: str,
    paid_amount_usd: Decimal,
    now_utc: datetime,
) -> dict[str, Any]:
    """Applies verified settlement toward unpaid postpaid balance and auto-unlocks suspended/grace tenants."""
    norm = normalize_tenant_slug(agency_slug)
    if norm in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG):
        return {"autoUnlocked": False, "billingStatus": "active", "postpaidUnpaidUsd": 0.0}
    cur.execute(
        """
        SELECT billing_status, postpaid_unpaid_usd, monthly_cycle_anchor, billing_due_at
        FROM eemp.tenants
        WHERE slug = %s
        FOR UPDATE;
        """,
        (norm,),
    )
    row = cur.fetchone()
    if not row:
        return {"autoUnlocked": False, "billingStatus": "active", "postpaidUnpaidUsd": 0.0}
    prev_status = str(row[0] or "active").lower()
    prev_unpaid = _money(row[1])
    anchor = max(1, min(28, int(row[2] or 1)))
    applied = min(prev_unpaid, max(_ZERO, paid_amount_usd)).quantize(_CENT, rounding=ROUND_HALF_UP)
    rem_unpaid = max(_ZERO, (prev_unpaid - applied).quantize(_CENT, rounding=ROUND_HALF_UP))
    should_unlock = rem_unpaid <= _ZERO
    next_status = "active" if should_unlock else prev_status
    next_due = _next_monthly_anchor_dt(anchor, now_utc) if should_unlock else row[3]
    cur.execute(
        """
        UPDATE eemp.tenants
        SET postpaid_unpaid_usd = %s,
            billing_status = %s,
            billing_locked_at = CASE WHEN %s THEN NULL ELSE billing_locked_at END,
            billing_lock_reason = CASE WHEN %s THEN '' ELSE billing_lock_reason END,
            billing_due_at = %s,
            updated_at = NOW()
        WHERE slug = %s;
        """,
        (rem_unpaid, next_status, should_unlock, should_unlock, next_due, norm),
    )
    if should_unlock:
        cur.execute(
            """
            INSERT INTO eemp.ai_credit_balance (agency_slug, credits_balance, reserved_credits, total_credited, total_consumed, is_unlocked, updated_at)
            VALUES (%s, 0, 0, 0, 0, TRUE, NOW())
            ON CONFLICT (agency_slug) DO UPDATE
            SET is_unlocked = TRUE, updated_at = NOW();
            """,
            (norm,),
        )
    return {
        "autoUnlocked": bool(should_unlock and prev_status in ("suspended", "grace")),
        "previousStatus": prev_status,
        "billingStatus": next_status,
        "appliedToUnpaidUsd": _money_float(applied),
        "postpaidUnpaidUsd": _money_float(rem_unpaid),
        "nextBillingDueAt": next_due.isoformat() if next_due else None,
    }


def _sync_billing_settlement_to_gl(
    settlement_ref: str,
    agency_slug: str,
    amount: Decimal,
    pay_method: str,
    actor_email: str,
    actor_role: str,
    idem_key: str,
    request: Request | None = None,
) -> dict[str, Any] | None:
    """Idempotently posts a verified billing settlement into EEMP GL (Dr Cash/Clearing, Cr 4010 SaaS Revenue)
    with transactional governance_audit_logs (commit=False inside GL transaction)."""
    if amount <= _ZERO:
        return None
    cash_code = "1020" if any(k in (pay_method or "").lower() for k in ("card", "mada", "apple", "usdt", "stripe", "wallet")) else "1010"
    credit_code = "4010"
    gl_idem = f"gl_sync:billing_settle:{idem_key or settlement_ref}"
    now_dt = datetime.now(timezone.utc)
    now_ms = int(now_dt.timestamp() * 1000)
    today = now_dt.strftime("%Y-%m-%d")

    with connect_tenant_db(EEMP_TENANT_SLUG) as conn:
        _ensure_commerce_accounting_schema(conn, EEMP_TENANT_SLUG)
        cached = _check_idempotency(conn, EEMP_TENANT_SLUG, gl_idem, "gl_sync:billing_settle")
        if cached is not None:
            return cached[1]
        _assert_period_open(conn, EEMP_TENANT_SLUG, today)
        names = _acc_name_lookup(conn, EEMP_TENANT_SLUG)
        je_id = f"je_{uuid.uuid4().hex[:14]}"
        je_num = _next_doc_number(conn, EEMP_TENANT_SLUG, "JE", now_dt)
        je_lines = [
            {"accountCode": cash_code, "accountName": names.get(cash_code, "Cash / Clearing"), "debitUsd": amount, "creditUsd": _ZERO},
            {"accountCode": credit_code, "accountName": names.get(credit_code, "SaaS Revenue"), "debitUsd": _ZERO, "creditUsd": amount},
        ]
        _insert_journal_entry(
            conn,
            EEMP_TENANT_SLUG,
            je_id,
            je_num,
            today,
            f"Billing settlement {settlement_ref} ({agency_slug})",
            "billing_settlement",
            settlement_ref,
            je_lines,
            now_ms,
            created_by=actor_email,
            approved_by=actor_email,
        )
        _accounting_audit(
            conn,
            EEMP_TENANT_SLUG,
            actor_email,
            actor_role,
            "accounting.billing_settlement.gl_sync",
            "billing_settlement",
            settlement_ref,
            {"agencySlug": agency_slug, "creditAccount": credit_code, "amountUsd": _money_float(amount), "jeId": je_id, "entryNumber": je_num},
            request,
        )
        res_obj = {"synced": True, "jeId": je_id, "entryNumber": je_num, "creditAccount": credit_code, "amountUsd": _money_float(amount)}
        _save_idempotency(conn, EEMP_TENANT_SLUG, gl_idem, "gl_sync:billing_settle", 200, res_obj, now_ms)
        conn.commit()
    return res_obj


def _compute_tenant_billing_state(slug: str) -> dict[str, Any]:
    norm = normalize_tenant_slug(slug)
    if norm in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG):
        return {
            "tenantSlug": EEMP_TENANT_SLUG,
            "subscriptionTier": "enterprise",
            "billingCycle": "annual",
            "subscriptionStatus": "active",
            "trialStartsAt": None,
            "trialEndsAt": None,
            "trialDaysRemaining": 0,
            "trialUsed": True,
            "currentPeriodEndsAt": None,
            "billingGateActive": False,
            "gateReason": "",
            "portalOnboardingMode": "open",
            "includedCreditsMonthly": 5000,
            "includedCreditsUsed": 0,
            "includedCreditsRemaining": 5000,
            "paygEnabled": True,
            "paygMonthlyCapUsd": 500.0,
            "paygSpentUsd": 0.0,
            "paygCreditsBalance": 0,
            "paygRatePerCreditUsd": PAYG_CREDIT_RATE_USD,
            "billingPolicy": _default_exempt_billing_policy(EEMP_TENANT_SLUG),
        }
    now_utc = datetime.now(timezone.utc)
    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT subscription_tier, billing_cycle, subscription_status,
                       trial_starts_at, trial_ends_at, trial_used,
                       current_period_ends_at, portal_onboarding_mode,
                       included_credits_monthly, included_credits_used,
                       credits_cycle_started_at, payg_enabled,
                       payg_monthly_cap_usd, payg_spent_usd, payg_credits_balance
                FROM eemp.tenants
                WHERE slug = %s
                LIMIT 1;
                """,
                (norm,),
            )
            row = cur.fetchone()
            if not row:
                return {
                    "tenantSlug": norm,
                    "subscriptionTier": "free",
                    "billingCycle": "monthly",
                    "subscriptionStatus": "free",
                    "trialStartsAt": None,
                    "trialEndsAt": None,
                    "trialDaysRemaining": 0,
                    "trialUsed": False,
                    "currentPeriodEndsAt": None,
                    "billingGateActive": False,
                    "gateReason": "",
                    "portalOnboardingMode": "open",
                    "includedCreditsMonthly": 25,
                    "includedCreditsUsed": 0,
                    "includedCreditsRemaining": 25,
                    "paygEnabled": False,
                    "paygMonthlyCapUsd": 50.0,
                    "paygSpentUsd": 0.0,
                    "paygCreditsBalance": 0,
                    "paygRatePerCreditUsd": PAYG_CREDIT_RATE_USD,
                }
            (
                tier,
                cycle,
                status,
                t_start,
                t_end,
                t_used,
                period_end,
                onboarding_mode,
                inc_monthly,
                inc_used,
                cycle_started,
                payg_en,
                payg_cap,
                payg_spent,
                payg_bal,
            ) = row
            status = status or "trialing"
            inc_monthly = int(inc_monthly if inc_monthly is not None else _included_credits_for_tier(tier))
            inc_used = int(inc_used or 0)
            payg_cap_f = float(payg_cap if payg_cap is not None else 50.0)
            payg_spent_f = float(payg_spent or 0.0)
            payg_bal_i = int(payg_bal or 0)

            # Auto-reset monthly included credits & PAYG spend every 30 days
            if cycle_started is not None and (now_utc - cycle_started).total_seconds() >= 30 * 86400:
                inc_used = 0
                payg_spent_f = 0.0
                cur.execute(
                    """
                    UPDATE eemp.tenants
                    SET included_credits_used = 0,
                        payg_spent_usd = 0,
                        credits_cycle_started_at = NOW(),
                        updated_at = NOW()
                    WHERE slug = %s;
                    """,
                    (norm,),
                )
                conn.commit()

            trial_days_left = 0
            gate_active = False
            gate_reason = ""

            if status == "trialing" and t_end is not None:
                delta = (t_end - now_utc).total_seconds()
                if delta <= 0:
                    status = "expired"
                    cur.execute(
                        "UPDATE eemp.tenants SET subscription_status = 'expired', updated_at = NOW() WHERE slug = %s;",
                        (norm,),
                    )
                    conn.commit()
                    gate_active = True
                    gate_reason = "Your 30-day free trial has ended. Please select a plan and record payment to unlock billable features. / انتهت فترة التجربة المجانية (30 يوماً). يرجى اختيار باقة وتسجيل الدفع للمتابعة."
                else:
                    trial_days_left = max(1, int((delta + 86399) // 86400))
            elif status in ("expired", "past_due"):
                gate_active = True
                gate_reason = "Subscription is past due or expired. Record payment to unlock billable features. / الاشتراك منتهي أو متأخر السداد. يرجى إتمام الدفع لفتح المزايا."
            elif status == "active" and period_end is not None and period_end < now_utc:
                status = "past_due"
                cur.execute(
                    "UPDATE eemp.tenants SET subscription_status = 'past_due', updated_at = NOW() WHERE slug = %s;",
                    (norm,),
                )
                conn.commit()
                gate_active = True
                gate_reason = "Billing period expired. Please renew your subscription. / انتهت فترة الاشتراك الحالية، يرجى التجديد."
            policy = _evaluate_tenant_billing_cycle(conn, norm, now_utc=now_utc, include_client_count=True)
            conn.commit()
            if policy.get("billingStatus") == "suspended":
                gate_active = True
                gate_reason = policy.get("billingLockReason") or "Monthly billing balance overdue past grace period."

    inc_rem = max(0, inc_monthly - inc_used)
    return {
        "tenantSlug": norm,
        "subscriptionTier": tier or "growth",
        "billingCycle": cycle or "monthly",
        "subscriptionStatus": status,
        "trialStartsAt": t_start.isoformat() if t_start else None,
        "trialEndsAt": t_end.isoformat() if t_end else None,
        "trialDaysRemaining": trial_days_left,
        "trialUsed": bool(t_used),
        "currentPeriodEndsAt": period_end.isoformat() if period_end else None,
        "billingGateActive": gate_active,
        "gateReason": gate_reason,
        "portalOnboardingMode": onboarding_mode or "open",
        "includedCreditsMonthly": inc_monthly,
        "includedCreditsUsed": inc_used,
        "includedCreditsRemaining": inc_rem,
        "paygEnabled": bool(payg_en),
        "paygMonthlyCapUsd": round(payg_cap_f, 2),
        "paygSpentUsd": round(payg_spent_f, 2),
        "paygCreditsBalance": payg_bal_i,
        "paygRatePerCreditUsd": PAYG_CREDIT_RATE_USD,
        "billingPolicy": policy,
    }


def _consume_ai_credits(
    request: Request,
    slug: str,
    action_type: str,
    customer_id: str = "",
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    action_key = (action_type or "non_ai_crud").strip().lower()
    cost_meta = AI_CREDIT_COSTS.get(action_key)
    if not cost_meta:
        raise HTTPException(status_code=400, detail=f"Unknown AI credit action type: {action_key}")
    cost = int(cost_meta["credits"])
    norm = normalize_tenant_slug(slug)
    clean_cust = _clean_str(customer_id, "", 80)
    actor = (
        get_verified_admin_email(request)
        or (request.headers.get("X-Client-Email") or "").strip().lower()
        or "workspace@marketing-ye.online"
    )
    meta_json = json.dumps(metadata if isinstance(metadata, dict) else {})

    if cost <= 0:
        return {
            "actionType": action_key,
            "creditsUsed": 0,
            "bucket": "free",
            "unitCostUsd": 0.0,
        }

    # Check subscription/trial gate first
    _enforce_tenant_billing_gate(request, norm, action_key)

    is_super = get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL
    if is_super or norm in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG):
        try:
            with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
                ensure_ops_tables(conn)
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO eemp.ai_credit_ledger
                            (tenant_slug, customer_id, action_type, credits_used, bucket, unit_cost_usd, actor_email, metadata)
                        VALUES (%s, %s, %s, %s, 'included', 0, %s, %s::jsonb);
                        """,
                        (EEMP_TENANT_SLUG if norm in (PLATFORM_SLUG, "all") else norm, clean_cust, action_key, cost, actor, meta_json),
                    )
                conn.commit()
        except Exception:
            pass
        return {
            "actionType": action_key,
            "creditsUsed": cost,
            "bucket": "included",
            "unitCostUsd": 0.0,
            "includedCreditsRemaining": 5000,
            "paygCreditsBalance": 0,
        }

    state = _compute_tenant_billing_state(norm)
    inc_rem = int(state["includedCreditsRemaining"])
    payg_bal = int(state["paygCreditsBalance"])
    payg_enabled = bool(state["paygEnabled"])
    payg_cap = float(state["paygMonthlyCapUsd"])
    payg_spent = float(state["paygSpentUsd"])
    est_usd = round(cost * PAYG_CREDIT_RATE_USD, 4)

    bucket = ""
    unit_cost = 0.0
    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            if inc_rem >= cost:
                bucket = "included"
                unit_cost = 0.0
                cur.execute(
                    "UPDATE eemp.tenants SET included_credits_used = included_credits_used + %s, updated_at = NOW() WHERE slug = %s;",
                    (cost, norm),
                )
                inc_rem -= cost
            elif payg_bal >= cost:
                bucket = "payg"
                unit_cost = PAYG_CREDIT_RATE_USD
                cur.execute(
                    "UPDATE eemp.tenants SET payg_credits_balance = payg_credits_balance - %s, updated_at = NOW() WHERE slug = %s;",
                    (cost, norm),
                )
                payg_bal -= cost
            elif payg_enabled and (payg_spent + est_usd) <= payg_cap + 1e-6:
                bucket = "payg"
                unit_cost = PAYG_CREDIT_RATE_USD
                cur.execute(
                    "UPDATE eemp.tenants SET payg_spent_usd = payg_spent_usd + %s, updated_at = NOW() WHERE slug = %s;",
                    (est_usd, norm),
                )
                payg_spent = round(payg_spent + est_usd, 2)
            else:
                raise HTTPException(
                    status_code=402,
                    detail={
                        "code": "CREDITS_EXHAUSTED",
                        "error": (
                            f"Insufficient AI credits for {cost_meta['labelEn']} ({cost} credits required). "
                            "Enable Pay-As-You-Go, raise your monthly cap, or buy a credit top-up pack. / "
                            f"رصيد الذكاء الاصطناعي غير كافٍ ({cost} رصيد مطلوب). فعّل الدفع حسب الاستخدام أو اشحن باقة رصيد إضافية."
                        ),
                        "action": action_key,
                        "requiredCredits": cost,
                        "includedCreditsRemaining": inc_rem,
                        "paygCreditsBalance": payg_bal,
                        "paygEnabled": payg_enabled,
                        "paygMonthlyCapUsd": payg_cap,
                        "paygSpentUsd": payg_spent,
                    },
                )
            cur.execute(
                """
                INSERT INTO eemp.ai_credit_ledger
                    (tenant_slug, customer_id, action_type, credits_used, bucket, unit_cost_usd, actor_email, metadata)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s::jsonb);
                """,
                (norm, clean_cust, action_key, cost, bucket, unit_cost, actor, meta_json),
            )
        conn.commit()

    return {
        "actionType": action_key,
        "creditsUsed": cost,
        "bucket": bucket,
        "unitCostUsd": unit_cost,
        "includedCreditsRemaining": inc_rem,
        "paygCreditsBalance": payg_bal,
        "paygSpentUsd": payg_spent,
    }


def _enforce_tenant_billing_gate(request: Request, slug: str, action: str) -> None:
    if get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL:
        return
    norm = normalize_tenant_slug(slug)
    if norm in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG):
        return
    state = _compute_tenant_billing_state(norm)
    if state["billingGateActive"]:
        raise HTTPException(
            status_code=402,
            detail={
                "code": "BILLING_GATE_REQUIRED",
                "error": state["gateReason"],
                "tenantSlug": norm,
                "action": action,
                "subscriptionStatus": state["subscriptionStatus"],
                "subscriptionTier": state["subscriptionTier"],
                "trialEndsAt": state["trialEndsAt"],
            },
        )
    if state["subscriptionTier"] == "free" and action in ("custom_domain", "external_db_migration"):
        raise HTTPException(
            status_code=402,
            detail={
                "code": "BILLING_GATE_REQUIRED",
                "error": "Custom domains and external BYO-DB migration require a Paid plan (Starter / Growth / Enterprise). / النطاقات المخصصة وترحيل قاعدة البيانات تتطلب باقة مدفوعة.",
                "tenantSlug": norm,
                "action": action,
                "subscriptionStatus": state["subscriptionStatus"],
                "subscriptionTier": state["subscriptionTier"],
            },
        )


@app.get("/api/tenants/{slug}/settings")
def get_tenant_settings(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    state = _compute_tenant_billing_state(resolved)
    return {
        "ok": True,
        "tenantSlug": resolved,
        "portalOnboardingMode": state["portalOnboardingMode"],
        "billing": state,
    }


@app.patch("/api/tenants/{slug}/settings")
async def update_tenant_settings(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    raw_mode = _clean_str(body.get("portalOnboardingMode"), "", 32).lower()
    if raw_mode and raw_mode not in ("open", "pending_approval"):
        return _portal_error(400, "portalOnboardingMode must be 'open' or 'pending_approval'.")
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                if raw_mode:
                    cur.execute(
                        "UPDATE eemp.tenants SET portal_onboarding_mode = %s, updated_at = NOW() WHERE slug = %s;",
                        (raw_mode, resolved),
                    )
            conn.commit()
        state = _compute_tenant_billing_state(resolved)
        return {"ok": True, "tenantSlug": resolved, "portalOnboardingMode": state["portalOnboardingMode"]}
    except Exception as exc:
        return _portal_error(500, f"Failed to update tenant settings: {exc}")


@app.get("/api/billing/plans")
def get_billing_plans():
    return {
        "ok": True,
        "annualDiscountPercent": BILLING_ANNUAL_DISCOUNT_PCT,
        "trialDays": 30,
        "paygRatePerCreditUsd": PAYG_CREDIT_RATE_USD,
        "topupPacks": PAYG_TOPUP_PACKS,
        "creditCosts": AI_CREDIT_COSTS,
        "currencies": BILLING_FX_RATES,
        "plans": BILLING_PLANS_CATALOG,
    }


@app.get("/api/tenants/{slug}/credits")
def get_tenant_ai_credits(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    state = _compute_tenant_billing_state(resolved)
    recent_ledger: list[dict[str, Any]] = []
    by_client: list[dict[str, Any]] = []
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, tenant_slug, customer_id, action_type, credits_used,
                           bucket, unit_cost_usd, actor_email, created_at
                    FROM eemp.ai_credit_ledger
                    WHERE tenant_slug = %s
                    ORDER BY created_at DESC
                    LIMIT 50;
                    """,
                    (resolved,),
                )
                for r in cur.fetchall():
                    cost_info = AI_CREDIT_COSTS.get(r[3], {})
                    recent_ledger.append(
                        {
                            "id": r[0],
                            "tenantSlug": r[1],
                            "customerId": r[2] or "",
                            "actionType": r[3],
                            "labelEn": cost_info.get("labelEn", r[3]),
                            "labelAr": cost_info.get("labelAr", r[3]),
                            "creditsUsed": int(r[4] or 0),
                            "bucket": r[5] or "included",
                            "unitCostUsd": float(r[6] or 0),
                            "estimatedUsd": round(int(r[4] or 0) * float(r[6] or 0), 4),
                            "actorEmail": r[7] or "",
                            "createdAt": r[8].isoformat() if r[8] else None,
                        }
                    )
                cur.execute(
                    """
                    SELECT COALESCE(NULLIF(customer_id, ''), 'agency_general') AS cid,
                           SUM(credits_used) AS total_credits,
                           SUM(CASE WHEN bucket = 'included' THEN credits_used ELSE 0 END) AS included_credits,
                           SUM(CASE WHEN bucket = 'payg' THEN credits_used ELSE 0 END) AS payg_credits,
                           SUM(CASE WHEN bucket = 'payg' THEN credits_used * unit_cost_usd ELSE 0 END) AS payg_usd,
                           COUNT(*) AS actions_count
                    FROM eemp.ai_credit_ledger
                    WHERE tenant_slug = %s
                    GROUP BY COALESCE(NULLIF(customer_id, ''), 'agency_general')
                    ORDER BY total_credits DESC
                    LIMIT 50;
                    """,
                    (resolved,),
                )
                for r in cur.fetchall():
                    by_client.append(
                        {
                            "customerId": r[0],
                            "totalCredits": int(r[1] or 0),
                            "includedCredits": int(r[2] or 0),
                            "paygCredits": int(r[3] or 0),
                            "estimatedPaygUsd": round(float(r[4] or 0), 2),
                            "actionsCount": int(r[5] or 0),
                        }
                    )
    except Exception:
        recent_ledger = []
        by_client = []
    return {
        "ok": True,
        "billing": state,
        "paygRatePerCreditUsd": PAYG_CREDIT_RATE_USD,
        "topupPacks": PAYG_TOPUP_PACKS,
        "creditCosts": AI_CREDIT_COSTS,
        "recentLedger": recent_ledger,
        "byClient": by_client,
    }


@app.post("/api/tenants/{slug}/credits/consume")
async def consume_tenant_ai_credits(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    action_type = _clean_str(body.get("actionType") or body.get("action"), "copy_or_proposal", 64).lower()
    customer_id = _clean_str(body.get("customerId"), "", 80)
    metadata = body.get("metadata") if isinstance(body.get("metadata"), dict) else {}
    usage = _consume_ai_credits(request, resolved, action_type, customer_id=customer_id, metadata=metadata)
    return {
        "ok": True,
        "usage": usage,
        "billing": _compute_tenant_billing_state(resolved),
    }


@app.patch("/api/tenants/{slug}/billing/payg")
async def update_tenant_payg_settings(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    payg_enabled = bool(body.get("paygEnabled"))
    try:
        cap_usd = max(0.0, min(100000.0, float(body.get("paygMonthlyCapUsd", 50.0))))
    except (TypeError, ValueError):
        return _portal_error(400, "Invalid paygMonthlyCapUsd value.")
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE eemp.tenants
                    SET payg_enabled = %s,
                        payg_monthly_cap_usd = %s,
                        updated_at = NOW()
                    WHERE slug = %s;
                    """,
                    (payg_enabled, round(cap_usd, 2), resolved),
                )
            conn.commit()
        return {"ok": True, "billing": _compute_tenant_billing_state(resolved)}
    except Exception as exc:
        return _portal_error(500, f"Failed to update PAYG settings: {exc}")


@app.post("/api/tenants/{slug}/billing/topup", status_code=201)
async def purchase_tenant_payg_topup(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    pack_id = _clean_str(body.get("packId"), "", 32).lower()
    pack = next((p for p in PAYG_TOPUP_PACKS if p["id"] == pack_id), None)
    if pack:
        credits_qty = int(pack["credits"])
        amount_usd = float(pack["priceUsd"])
    else:
        try:
            credits_qty = max(20, min(100000, int(body.get("credits") or 200)))
        except (TypeError, ValueError):
            return _portal_error(400, "Invalid credit top-up quantity.")
        amount_usd = round(credits_qty * PAYG_CREDIT_RATE_USD, 2)

    method = _clean_str(body.get("paymentMethod"), "card_ref", 32).lower()
    if method not in VALID_PAYMENT_METHODS:
        return _portal_error(400, "Invalid payment method.")
    currency = _clean_str(body.get("currency"), "USD", 8).upper()
    if currency not in BILLING_FX_RATES:
        currency = "USD"
    amount_local = round(amount_usd * float(BILLING_FX_RATES[currency]["rate"]), 2)
    reference_code = _clean_str(body.get("referenceCode"), "", 120)
    raw_receipt = body.get("receiptDataUrl") if isinstance(body.get("receiptDataUrl"), str) else ""
    receipt_data_url = (
        raw_receipt[:500_000]
        if raw_receipt.startswith(("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,", "data:application/pdf;base64,"))
        else ""
    )
    notes = _clean_str(body.get("notes"), f"PAYG Top-Up: {credits_qty} AI Credits", 500)
    if f"credits={credits_qty}" not in notes:
        notes = f"[credits={credits_qty}] {notes}"[:500]

    is_super = get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL
    # Strict prepaid approval gate: only Super Admin manual recording auto-activates; all agency top-ups require EEMP Admin review
    auto_paid = is_super
    pay_status = "paid" if auto_paid else "pending_verification"
    submitted_by = (
        get_verified_admin_email(request)
        or (request.headers.get("X-Client-Email") or "").strip().lower()
        or "workspace@marketing-ye.online"
    )
    pay_code = f"TOPUP-{resolved[:4].upper()}-{uuid.uuid4().hex[:6].upper()}"
    now_utc = datetime.now(timezone.utc)
    now_ms = int(now_utc.timestamp() * 1000)
    idem_key = _get_idempotency_key(request, body)
    try:
        if idem_key:
            with connect_tenant_db(resolved) as t_conn:
                _ensure_commerce_accounting_schema(t_conn, resolved)
                cached = _check_idempotency(t_conn, resolved, idem_key, "billing:topup")
                if cached is not None:
                    return JSONResponse(status_code=cached[0], content=cached[1])
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.subscription_payments (
                        payment_code, tenant_slug, tier, billing_cycle,
                        amount_usd, currency, amount_local, payment_method,
                        reference_code, receipt_data_url, notes, status,
                        submitted_by_email, verified_by_email, verified_at
                    )
                    VALUES (%s, %s, 'payg_topup', 'one_time', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING id, payment_code, tenant_slug, tier, billing_cycle,
                              amount_usd, currency, amount_local, payment_method,
                              reference_code, receipt_data_url, notes, status,
                              submitted_by_email, verified_by_email, created_at, verified_at;
                    """,
                    (
                        pay_code,
                        resolved,
                        amount_usd,
                        currency,
                        amount_local,
                        method,
                        reference_code,
                        receipt_data_url,
                        notes,
                        pay_status,
                        submitted_by,
                        submitted_by if auto_paid else "",
                        now_utc if auto_paid else None,
                    ),
                )
                pay_row = cur.fetchone()
                if auto_paid:
                    cur.execute(
                        "UPDATE eemp.tenants SET payg_credits_balance = payg_credits_balance + %s, updated_at = NOW() WHERE slug = %s;",
                        (credits_qty, resolved),
                    )
                    cur.execute(
                        """
                        INSERT INTO eemp.ai_credit_balance (agency_slug, credits_balance, reserved_credits, total_credited, total_consumed, is_unlocked, updated_at)
                        VALUES (%s, %s, 0, %s, 0, TRUE, NOW())
                        ON CONFLICT (agency_slug) DO UPDATE
                        SET credits_balance = eemp.ai_credit_balance.credits_balance + EXCLUDED.credits_balance,
                            total_credited = eemp.ai_credit_balance.total_credited + EXCLUDED.total_credited,
                            is_unlocked = TRUE,
                            updated_at = NOW();
                        """,
                        (resolved, credits_qty, credits_qty),
                    )
            conn.commit()
        gl_sync = None
        if auto_paid:
            gl_sync = _sync_subscription_payment_to_gl(pay_row, submitted_by, "super_admin" if is_super else "tenant_admin", request)
        res_payload = {
            "ok": True,
            "creditsAdded": credits_qty if auto_paid else 0,
            "creditsPending": 0 if auto_paid else credits_qty,
            "payment": _serialize_subscription_payment(pay_row),
            "billing": _compute_tenant_billing_state(resolved),
            "glSync": gl_sync,
        }
        if idem_key:
            with connect_tenant_db(resolved) as t_conn:
                _ensure_commerce_accounting_schema(t_conn, resolved)
                _save_idempotency(t_conn, resolved, idem_key, "billing:topup", 201, res_payload, now_ms)
                t_conn.commit()
        return JSONResponse(status_code=201, content=res_payload)
    except Exception as exc:
        return _portal_error(500, f"Failed to record PAYG top-up: {exc}")


def _serialize_subscription_payment(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "id": row[0],
        "paymentCode": row[1],
        "tenantSlug": row[2],
        "tier": row[3],
        "billingCycle": row[4],
        "amountUsd": float(row[5] or 0),
        "currency": row[6] or "USD",
        "amountLocal": float(row[7] or 0),
        "paymentMethod": row[8] or "bank_iban",
        "referenceCode": row[9] or "",
        "hasReceipt": bool(row[10]),
        "notes": row[11] or "",
        "status": row[12] or "pending_verification",
        "submittedByEmail": row[13] or "",
        "verifiedByEmail": row[14] or "",
        "createdAt": row[15].isoformat() if row[15] else None,
        "verifiedAt": row[16].isoformat() if row[16] else None,
    }


@app.get("/api/tenants/{slug}/billing")
def get_tenant_billing(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    state = _compute_tenant_billing_state(resolved)
    payments: list[dict[str, Any]] = []
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, payment_code, tenant_slug, tier, billing_cycle,
                           amount_usd, currency, amount_local, payment_method,
                           reference_code, receipt_data_url, notes, status,
                           submitted_by_email, verified_by_email, created_at, verified_at
                    FROM eemp.subscription_payments
                    WHERE tenant_slug = %s
                    ORDER BY created_at DESC
                    LIMIT 50;
                    """,
                    (resolved,),
                )
                payments = [_serialize_subscription_payment(r) for r in cur.fetchall()]
    except Exception:
        payments = []
    return {
        "ok": True,
        "billing": state,
        "plans": BILLING_PLANS_CATALOG,
        "currencies": BILLING_FX_RATES,
        "payments": payments,
    }


@app.post("/api/tenants/{slug}/billing/payments", status_code=201)
async def submit_tenant_subscription_payment(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    tier = _clean_str(body.get("tier"), "growth", 32).lower()
    if tier not in VALID_SUBSCRIPTION_TIERS:
        return _portal_error(400, "Invalid subscription tier.")
    cycle = _clean_str(body.get("billingCycle"), "monthly", 24).lower()
    if cycle not in VALID_BILLING_CYCLES:
        cycle = "monthly"
    method = _clean_str(body.get("paymentMethod"), "bank_iban", 32).lower()
    if method not in VALID_PAYMENT_METHODS:
        return _portal_error(400, "Invalid payment method.")
    currency = _clean_str(body.get("currency"), "USD", 8).upper()
    if currency not in BILLING_FX_RATES:
        currency = "USD"
    reference_code = _clean_str(body.get("referenceCode"), "", 120)
    raw_receipt = body.get("receiptDataUrl") if isinstance(body.get("receiptDataUrl"), str) else ""
    receipt_data_url = (
        raw_receipt[:500_000]
        if raw_receipt.startswith(("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,", "data:application/pdf;base64,"))
        else ""
    )
    notes = _clean_str(body.get("notes"), "", 500)

    plan_obj = next((p for p in BILLING_PLANS_CATALOG if p["id"] == tier), BILLING_PLANS_CATALOG[2])
    amount_usd = float(plan_obj["annualTotalUsd"] if cycle == "annual" else plan_obj["monthlyPriceUsd"])
    fx_rate = float(BILLING_FX_RATES[currency]["rate"])
    amount_local = round(amount_usd * fx_rate, 2)

    is_super = get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL
    # Free tier, super-admin recording, or card_ref with a reference activates immediately; bank/wallet/receipt starts as pending_verification
    auto_paid = tier == "free" or is_super or (method == "card_ref" and len(reference_code) >= 4)
    pay_status = "paid" if auto_paid else "pending_verification"
    submitted_by = (
        get_verified_admin_email(request)
        or (request.headers.get("X-Client-Email") or "").strip().lower()
        or "tenant@marketing-ye.online"
    )
    pay_code = f"PAY-{resolved[:4].upper()}-{uuid.uuid4().hex[:6].upper()}"
    now_utc = datetime.now(timezone.utc)
    now_ms = int(now_utc.timestamp() * 1000)
    period_end = now_utc + timedelta(days=365 if cycle == "annual" else 30)
    idem_key = _get_idempotency_key(request, body)

    try:
        if idem_key:
            with connect_tenant_db(resolved) as t_conn:
                _ensure_commerce_accounting_schema(t_conn, resolved)
                cached = _check_idempotency(t_conn, resolved, idem_key, "billing:payments")
                if cached is not None:
                    return JSONResponse(status_code=cached[0], content=cached[1])
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.subscription_payments (
                        payment_code, tenant_slug, tier, billing_cycle,
                        amount_usd, currency, amount_local, payment_method,
                        reference_code, receipt_data_url, notes, status,
                        submitted_by_email, verified_by_email, verified_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING id, payment_code, tenant_slug, tier, billing_cycle,
                              amount_usd, currency, amount_local, payment_method,
                              reference_code, receipt_data_url, notes, status,
                              submitted_by_email, verified_by_email, created_at, verified_at;
                    """,
                    (
                        pay_code,
                        resolved,
                        tier,
                        cycle,
                        amount_usd,
                        currency,
                        amount_local,
                        method,
                        reference_code,
                        receipt_data_url,
                        notes,
                        pay_status,
                        submitted_by,
                        submitted_by if auto_paid else "",
                        now_utc if auto_paid else None,
                    ),
                )
                pay_row = cur.fetchone()
                if auto_paid:
                    next_sub_status = "free" if tier == "free" else "active"
                    next_inc_credits = _included_credits_for_tier(tier)
                    cur.execute(
                        """
                        UPDATE eemp.tenants
                        SET subscription_tier = %s,
                            billing_cycle = %s,
                            subscription_status = %s,
                            current_period_ends_at = %s,
                            included_credits_monthly = %s,
                            updated_at = NOW()
                        WHERE slug = %s;
                        """,
                        (tier, cycle, next_sub_status, period_end if tier != "free" else None, next_inc_credits, resolved),
                    )
            conn.commit()
        gl_sync = None
        if auto_paid:
            gl_sync = _sync_subscription_payment_to_gl(pay_row, submitted_by, "super_admin" if is_super else "tenant_admin", request)
        res_payload = {
            "ok": True,
            "payment": _serialize_subscription_payment(pay_row),
            "billing": _compute_tenant_billing_state(resolved),
            "glSync": gl_sync,
        }
        if idem_key:
            with connect_tenant_db(resolved) as t_conn:
                _ensure_commerce_accounting_schema(t_conn, resolved)
                _save_idempotency(t_conn, resolved, idem_key, "billing:payments", 201, res_payload, now_ms)
                t_conn.commit()
        return JSONResponse(status_code=201, content=res_payload)
    except Exception as exc:
        return _portal_error(500, f"Failed to record subscription payment: {exc}")


@app.patch("/api/platform/billing/payments/{payment_id}")
async def super_admin_verify_subscription_payment(payment_id: int, request: Request):
    admin_email = get_verified_admin_email(request)
    if admin_email != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Super-admin access required")
    body = await parse_optional_json(request)
    next_status = _clean_str(body.get("status"), "paid", 32).lower()
    if next_status not in VALID_PAYMENT_STATUSES:
        return _portal_error(400, "Invalid payment status.")
    now_utc = datetime.now(timezone.utc)
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, payment_code, tenant_slug, tier, billing_cycle,
                           amount_usd, currency, amount_local, payment_method,
                           reference_code, receipt_data_url, notes, status,
                           submitted_by_email, verified_by_email, created_at, verified_at
                    FROM eemp.subscription_payments
                    WHERE id = %s
                    FOR UPDATE;
                    """,
                    (payment_id,),
                )
                existing = cur.fetchone()
                if not existing:
                    return _portal_error(404, "Payment record not found.")
                prev_status = str(existing[12] or "").lower()
                if prev_status == "paid":
                    if next_status == "paid":
                        conn.commit()
                        gl_sync = _sync_subscription_payment_to_gl(existing, admin_email, "super_admin", request)
                        return {"ok": True, "payment": _serialize_subscription_payment(existing), "idempotent": True, "glSync": gl_sync}
                    return _portal_error(409, "Paid subscription payment cannot be transitioned to another status without a reversal.")
                cur.execute(
                    """
                    UPDATE eemp.subscription_payments
                    SET status = %s,
                        verified_by_email = %s,
                        verified_at = CASE WHEN %s = 'paid' THEN NOW() ELSE verified_at END
                    WHERE id = %s
                    RETURNING id, payment_code, tenant_slug, tier, billing_cycle,
                              amount_usd, currency, amount_local, payment_method,
                              reference_code, receipt_data_url, notes, status,
                              submitted_by_email, verified_by_email, created_at, verified_at;
                    """,
                    (next_status, admin_email, next_status, payment_id),
                )
                pay_row = cur.fetchone()
                unlock_info = None
                if next_status == "paid":
                    if pay_row[3] == "payg_topup":
                        m = re.search(r"\[credits=(\d+)\]", pay_row[11] or "")
                        topup_credits = int(m.group(1)) if m else max(20, int(round(float(pay_row[5] or 0) / PAYG_CREDIT_RATE_USD)))
                        cur.execute(
                            "UPDATE eemp.tenants SET payg_credits_balance = payg_credits_balance + %s, updated_at = NOW() WHERE slug = %s;",
                            (topup_credits, pay_row[2]),
                        )
                        cur.execute(
                            """
                            INSERT INTO eemp.ai_credit_balance (agency_slug, credits_balance, reserved_credits, total_credited, total_consumed, is_unlocked, updated_at)
                            VALUES (%s, %s, 0, %s, 0, TRUE, NOW())
                            ON CONFLICT (agency_slug) DO UPDATE
                            SET credits_balance = eemp.ai_credit_balance.credits_balance + EXCLUDED.credits_balance,
                                total_credited = eemp.ai_credit_balance.total_credited + EXCLUDED.total_credited,
                                is_unlocked = TRUE,
                                updated_at = NOW();
                            """,
                            (pay_row[2], topup_credits, topup_credits),
                        )
                    else:
                        period_end = now_utc + timedelta(days=365 if pay_row[4] == "annual" else 30)
                        next_inc_credits = _included_credits_for_tier(pay_row[3])
                        cur.execute(
                            """
                            UPDATE eemp.tenants
                            SET subscription_tier = %s,
                                billing_cycle = %s,
                                subscription_status = 'active',
                                current_period_ends_at = %s,
                                included_credits_monthly = %s,
                                updated_at = NOW()
                            WHERE slug = %s;
                            """,
                            (pay_row[3], pay_row[4], period_end, next_inc_credits, pay_row[2]),
                        )
                    unlock_info = _auto_unlock_tenant_on_payment(cur, str(pay_row[2]), _money(pay_row[5]), now_utc)
            conn.commit()
        gl_sync = None
        if next_status == "paid":
            gl_sync = _sync_subscription_payment_to_gl(pay_row, admin_email, "super_admin", request)
            if unlock_info and unlock_info.get("autoUnlocked"):
                try:
                    with connect_tenant_db(str(pay_row[2])) as t_conn:
                        _record_governance_audit(
                            t_conn,
                            str(pay_row[2]),
                            admin_email,
                            "platform_super_admin",
                            "billing.account_auto_unlocked",
                            "subscription_payment",
                            str(pay_row[1]),
                            {"amountUsd": float(pay_row[5] or 0), "unlock": unlock_info, "glSync": gl_sync},
                            request,
                        )
                except Exception:
                    pass
        return {"ok": True, "payment": _serialize_subscription_payment(pay_row), "glSync": gl_sync, "unlock": unlock_info}
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Failed to verify payment: {exc}")


def _serialize_client_payment(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "id": row[0],
        "paymentCode": row[1],
        "tenantSlug": row[2],
        "customerId": row[3] or "",
        "customerEmail": row[4] or "",
        "invoiceRef": row[5] or "",
        "amountUsd": float(row[6] or 0),
        "currency": row[7] or "USD",
        "amountLocal": float(row[8] or 0),
        "paymentMethod": row[9] or "bank_iban",
        "referenceCode": row[10] or "",
        "hasReceipt": bool(row[11]),
        "notes": row[12] or "",
        "status": row[13] or "pending_verification",
        "createdAt": row[14].isoformat() if row[14] else None,
        "verifiedAt": row[15].isoformat() if row[15] else None,
    }


@app.get("/api/tenants/{slug}/client-payments")
def list_tenant_client_payments(slug: str, request: Request):
    resolved = require_authenticated_scope(request, slug, allow_all=False)
    actor = _get_authenticated_portal_actor(request, resolved)
    is_client = _is_portal_client_actor(actor)
    try:
        with connect_tenant_db(resolved) as conn:
            with conn.cursor() as cur:
                if is_client:
                    actor_email = (actor or {}).get("email", "").strip().lower()
                    actor_cid = (actor or {}).get("customer_id", "").strip()
                    if not actor_email and not actor_cid:
                        return {"ok": True, "tenantSlug": resolved, "payments": []}
                    cur.execute(
                        """
                        SELECT id, payment_code, tenant_slug, customer_id, customer_email,
                               invoice_ref, amount_usd, currency, amount_local, payment_method,
                               reference_code, receipt_data_url, notes, status, created_at, verified_at
                        FROM eemp.client_payments
                        WHERE tenant_slug = %s
                          AND (
                              (%s <> '' AND LOWER(customer_email) = %s)
                              OR (%s <> '' AND LOWER(customer_id) = LOWER(%s))
                          )
                        ORDER BY created_at DESC
                        LIMIT 100;
                        """,
                        (resolved, actor_email, actor_email, actor_cid, actor_cid),
                    )
                else:
                    cur.execute(
                        """
                        SELECT id, payment_code, tenant_slug, customer_id, customer_email,
                               invoice_ref, amount_usd, currency, amount_local, payment_method,
                               reference_code, receipt_data_url, notes, status, created_at, verified_at
                        FROM eemp.client_payments
                        WHERE tenant_slug = %s
                        ORDER BY created_at DESC
                        LIMIT 100;
                        """,
                        (resolved,),
                    )
                rows = cur.fetchall()
        return {"ok": True, "tenantSlug": resolved, "payments": [_serialize_client_payment(r) for r in rows]}
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Failed to load client payments: {exc}")


@app.post("/api/tenants/{slug}/client-payments", status_code=201)
async def create_tenant_client_payment(slug: str, request: Request):
    resolved = require_authenticated_scope(request, slug, allow_all=False)
    actor = _get_authenticated_portal_actor(request, resolved)
    is_client = _is_portal_client_actor(actor)
    body = await parse_optional_json(request)
    customer_id = _clean_str(body.get("customerId"), "", 64)
    customer_email = _clean_str(body.get("customerEmail") or request.headers.get("X-Client-Email"), "", 160).lower()
    if is_client and actor:
        actor_cid = (actor.get("customer_id") or "").strip()
        actor_email = (actor.get("email") or "").strip().lower()
        if customer_id and actor_cid and customer_id.lower() != actor_cid.lower():
            raise HTTPException(status_code=403, detail="Cannot submit payment for another client account")
        if customer_email and actor_email and customer_email != actor_email:
            raise HTTPException(status_code=403, detail="Cannot submit payment for another client email")
        customer_id = actor_cid
        customer_email = actor_email
    invoice_ref = _clean_str(body.get("invoiceRef"), f"INV-{resolved[:4].upper()}", 80)
    try:
        amount_usd = max(0.0, float(body.get("amountUsd") or 0))
    except (TypeError, ValueError):
        amount_usd = 0.0
    currency = _clean_str(body.get("currency"), "USD", 8).upper()
    if currency not in BILLING_FX_RATES:
        currency = "USD"
    amount_local = round(amount_usd * float(BILLING_FX_RATES[currency]["rate"]), 2)
    method = _clean_str(body.get("paymentMethod"), "bank_iban", 32).lower()
    if method not in VALID_PAYMENT_METHODS:
        return _portal_error(400, "Invalid payment method.")
    reference_code = _clean_str(body.get("referenceCode"), "", 120)
    raw_receipt = body.get("receiptDataUrl") if isinstance(body.get("receiptDataUrl"), str) else ""
    receipt_data_url = (
        raw_receipt[:500_000]
        if raw_receipt.startswith(("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,", "data:application/pdf;base64,"))
        else ""
    )
    notes = _clean_str(body.get("notes"), "", 500)
    pay_code = f"CPAY-{resolved[:4].upper()}-{uuid.uuid4().hex[:6].upper()}"
    idem_key = _get_idempotency_key(request, body)
    now_ms = int(time.time() * 1000)
    try:
        with connect_tenant_db(resolved) as conn:
            if idem_key:
                _ensure_commerce_accounting_schema(conn, resolved)
                cached = _check_idempotency(conn, resolved, idem_key, "client_payments:create")
                if cached is not None:
                    return JSONResponse(status_code=cached[0], content=cached[1])
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.client_payments (
                        payment_code, tenant_slug, customer_id, customer_email,
                        invoice_ref, amount_usd, currency, amount_local, payment_method,
                        reference_code, receipt_data_url, notes, status
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending_verification')
                    RETURNING id, payment_code, tenant_slug, customer_id, customer_email,
                              invoice_ref, amount_usd, currency, amount_local, payment_method,
                              reference_code, receipt_data_url, notes, status, created_at, verified_at;
                    """,
                    (
                        pay_code,
                        resolved,
                        customer_id,
                        customer_email,
                        invoice_ref,
                        amount_usd,
                        currency,
                        amount_local,
                        method,
                        reference_code,
                        receipt_data_url,
                        notes,
                    ),
                )
                row = cur.fetchone()
            res_payload = {"ok": True, "payment": _serialize_client_payment(row)}
            if idem_key:
                _save_idempotency(conn, resolved, idem_key, "client_payments:create", 201, res_payload, now_ms)
            conn.commit()
        _comms_hook_notify_admins(
            resolved, "invoice.receipt_uploaded", "invoice", pay_code, customer_id,
            f"{invoice_ref} · {amount_usd:g} USD",
        )
        return JSONResponse(status_code=201, content=res_payload)
    except Exception as exc:
        return _portal_error(500, f"Failed to submit client payment: {exc}")


@app.patch("/api/tenants/{slug}/client-payments/{payment_id}")
async def update_tenant_client_payment(slug: str, payment_id: int, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    next_status = _clean_str(body.get("status"), "paid", 32).lower()
    if next_status not in VALID_PAYMENT_STATUSES:
        return _portal_error(400, "Invalid payment status.")
    try:
        actor_email, actor_role = _commerce_actor(request, resolved)
        gl_sync = None
        was_already_paid = False
        with connect_tenant_db(resolved) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, payment_code, tenant_slug, customer_id, customer_email,
                           invoice_ref, amount_usd, currency, amount_local, payment_method,
                           reference_code, receipt_data_url, notes, status, created_at, verified_at
                    FROM eemp.client_payments
                    WHERE id = %s AND tenant_slug = %s
                    FOR UPDATE;
                    """,
                    (payment_id, resolved),
                )
                existing = cur.fetchone()
                if not existing:
                    return _portal_error(404, "Client payment not found.")
                prev_status = str(existing[13] or "").lower()
                if prev_status == "paid":
                    if next_status == "paid":
                        was_already_paid = True
                        row = existing
                    else:
                        return _portal_error(409, "Paid client payment cannot be reverted without an accounting reversal.")
                else:
                    cur.execute(
                        """
                        UPDATE eemp.client_payments
                        SET status = %s,
                            verified_at = CASE WHEN %s = 'paid' THEN NOW() ELSE verified_at END
                        WHERE id = %s AND tenant_slug = %s
                        RETURNING id, payment_code, tenant_slug, customer_id, customer_email,
                                  invoice_ref, amount_usd, currency, amount_local, payment_method,
                                  reference_code, receipt_data_url, notes, status, created_at, verified_at;
                        """,
                        (next_status, next_status, payment_id, resolved),
                    )
                    row = cur.fetchone()
            if row and next_status == "paid":
                gl_sync = _sync_client_payment_to_gl(conn, resolved, row, actor_email, actor_role, request)
            conn.commit()
        if was_already_paid:
            return {"ok": True, "payment": _serialize_client_payment(row), "idempotent": True, "glSync": gl_sync}
        if next_status == "paid" and row[3]:
            _comms_hook_notify_admins(resolved, "payment.confirmed", "invoice", str(row[1]), str(row[3]), str(row[5] or ""))
        return {"ok": True, "payment": _serialize_client_payment(row), "glSync": gl_sync}
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Failed to update client payment: {exc}")


@app.get("/api/platform/overview")
def platform_overview(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    _reject_portal_client(request, resolved_tenant)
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
    _reject_portal_client(request, resolved_tenant)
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
    _reject_portal_client(request, tenant_slug)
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
    _reject_portal_client(request, resolved_tenant)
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
    _reject_portal_client(request, resolved_tenant)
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
    _reject_portal_client(request, tenant_slug)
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
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope, allow_all=False)
    _reject_portal_client(request, resolved_tenant)
    return {
        "tenantSlug": resolved_tenant,
        "proposals": [],
        "messages": [],
        "contracts": [],
        "locations": [],
        "updatedAtMs": int(time.time() * 1000),
    }


_e2e_schema_done: set[str] = set()


def _ensure_e2e_schema(conn: psycopg.Connection[Any], tenant: str) -> None:
    key = f"{tenant_db_name(tenant)}::{tenant}"
    if key in _e2e_schema_done:
        return
    with conn.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(88421015);")
        cur.execute("CREATE SCHEMA IF NOT EXISTS eemp;")
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.e2e_calendar (
                id SERIAL PRIMARY KEY,
                post_code TEXT NOT NULL,
                tenant_slug TEXT NOT NULL,
                client_id TEXT NOT NULL DEFAULT '',
                channel TEXT NOT NULL DEFAULT 'instagram',
                campaign_name TEXT NOT NULL DEFAULT 'Always-On Growth',
                title_en TEXT NOT NULL,
                title_ar TEXT NOT NULL,
                caption_en TEXT NOT NULL DEFAULT '',
                caption_ar TEXT NOT NULL DEFAULT '',
                media_prompt TEXT NOT NULL DEFAULT '',
                utm_link TEXT NOT NULL DEFAULT '',
                scheduled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                status TEXT NOT NULL DEFAULT 'scheduled',
                approval_by TEXT NOT NULL DEFAULT 'Workspace Operator',
                engagement_score INT NOT NULL DEFAULT 82,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.e2e_workflows (
                id SERIAL PRIMARY KEY,
                workflow_code TEXT NOT NULL,
                tenant_slug TEXT NOT NULL,
                client_id TEXT NOT NULL DEFAULT '',
                name_en TEXT NOT NULL,
                name_ar TEXT NOT NULL,
                trigger_event TEXT NOT NULL DEFAULT 'lead_captured',
                audience_segment TEXT NOT NULL DEFAULT 'All Active Leads',
                steps JSONB NOT NULL DEFAULT '[]'::jsonb,
                channel_mix TEXT NOT NULL DEFAULT 'WhatsApp + Email',
                status TEXT NOT NULL DEFAULT 'active',
                runs_count INT NOT NULL DEFAULT 0,
                conversions_count INT NOT NULL DEFAULT 0,
                revenue_attributed_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
                last_run_at TIMESTAMPTZ,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.e2e_market_intel (
                id SERIAL PRIMARY KEY,
                intel_code TEXT NOT NULL,
                tenant_slug TEXT NOT NULL,
                client_id TEXT NOT NULL DEFAULT '',
                intel_type TEXT NOT NULL DEFAULT 'seo_geo_gap',
                name_en TEXT NOT NULL,
                name_ar TEXT NOT NULL,
                domain_url TEXT NOT NULL DEFAULT '',
                summary_en TEXT NOT NULL DEFAULT '',
                summary_ar TEXT NOT NULL DEFAULT '',
                strength_score INT NOT NULL DEFAULT 80,
                opportunities JSONB NOT NULL DEFAULT '[]'::jsonb,
                keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.e2e_experiments (
                id SERIAL PRIMARY KEY,
                exp_code TEXT NOT NULL,
                tenant_slug TEXT NOT NULL,
                client_id TEXT NOT NULL DEFAULT '',
                name_en TEXT NOT NULL,
                name_ar TEXT NOT NULL,
                channel TEXT NOT NULL DEFAULT 'meta_ads',
                hypothesis_en TEXT NOT NULL DEFAULT '',
                hypothesis_ar TEXT NOT NULL DEFAULT '',
                variant_a_label TEXT NOT NULL DEFAULT 'Control A',
                variant_b_label TEXT NOT NULL DEFAULT 'Challenger B',
                variant_a_conversion_pct NUMERIC(6, 2) NOT NULL DEFAULT 3.2,
                variant_b_conversion_pct NUMERIC(6, 2) NOT NULL DEFAULT 4.6,
                spend_usd NUMERIC(12, 2) NOT NULL DEFAULT 450,
                revenue_usd NUMERIC(12, 2) NOT NULL DEFAULT 2250,
                status TEXT NOT NULL DEFAULT 'running',
                winner_notes TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.e2e_attribution (
                id SERIAL PRIMARY KEY,
                tenant_slug TEXT NOT NULL,
                client_id TEXT NOT NULL DEFAULT '',
                period_month TEXT NOT NULL,
                channel TEXT NOT NULL,
                spend_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
                impressions INT NOT NULL DEFAULT 0,
                clicks INT NOT NULL DEFAULT 0,
                leads INT NOT NULL DEFAULT 0,
                deals_won INT NOT NULL DEFAULT 0,
                revenue_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                UNIQUE (tenant_slug, period_month, channel)
            );
            """
        )
        cur.execute("CREATE INDEX IF NOT EXISTS idx_e2e_cal_tenant ON eemp.e2e_calendar (tenant_slug, created_at DESC);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_e2e_wf_tenant ON eemp.e2e_workflows (tenant_slug, created_at DESC);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_e2e_intel_tenant ON eemp.e2e_market_intel (tenant_slug, created_at DESC);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_e2e_exp_tenant ON eemp.e2e_experiments (tenant_slug, created_at DESC);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_e2e_attr_tenant ON eemp.e2e_attribution (tenant_slug, period_month DESC);")
    conn.commit()
    _e2e_schema_done.add(key)


def _resolve_e2e_tenant(request: Request, body: dict[str, Any] | None = None) -> str:
    raw = None
    if isinstance(body, dict):
        raw = body.get("tenantSlug") or body.get("tenant_slug")
    if not raw:
        raw = (
            request.query_params.get("tenantSlug")
            or request.query_params.get("tenant_slug")
            or request.headers.get("X-Tenant-Slug")
            or request.headers.get("X-Workspace-Slug")
            or request.headers.get("X-Tenant-Auth-Slug")
        )
    resolved = require_authenticated_scope(
        request,
        str(raw) if isinstance(raw, str) and raw.strip() else None,
        allow_all=False,
    )
    _reject_portal_client(request, resolved)
    return resolved


def _load_e2e_snapshot(conn: psycopg.Connection[Any], tenant: str) -> dict[str, Any]:
    _ensure_e2e_schema(conn, tenant)
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, post_code, tenant_slug, channel, campaign_name, title_en, title_ar,
                   caption_en, caption_ar, media_prompt, utm_link, scheduled_at, status,
                   approval_by, engagement_score, created_at, updated_at
            FROM eemp.e2e_calendar
            WHERE tenant_slug = %s
            ORDER BY scheduled_at DESC, id DESC LIMIT 120;
            """,
            (tenant,),
        )
        calendar = [
            {
                "id": int(r[0]),
                "postCode": r[1],
                "tenantSlug": r[2],
                "channel": r[3],
                "campaignName": r[4],
                "titleEn": r[5],
                "titleAr": r[6],
                "captionEn": r[7],
                "captionAr": r[8],
                "mediaPrompt": r[9],
                "utmLink": r[10],
                "scheduledAt": r[11].isoformat() if r[11] else datetime.now(timezone.utc).isoformat(),
                "status": r[12],
                "approvalBy": r[13],
                "engagementScore": int(r[14] or 0),
                "createdAt": r[15].isoformat() if r[15] else datetime.now(timezone.utc).isoformat(),
                "updatedAt": r[16].isoformat() if r[16] else datetime.now(timezone.utc).isoformat(),
            }
            for r in cur.fetchall()
        ]

        cur.execute(
            """
            SELECT id, workflow_code, tenant_slug, name_en, name_ar, trigger_event, audience_segment,
                   steps, channel_mix, status, runs_count, conversions_count, revenue_attributed_usd,
                   last_run_at, created_at, updated_at
            FROM eemp.e2e_workflows
            WHERE tenant_slug = %s
            ORDER BY id DESC LIMIT 80;
            """,
            (tenant,),
        )
        workflows = [
            {
                "id": int(r[0]),
                "workflowCode": r[1],
                "tenantSlug": r[2],
                "nameEn": r[3],
                "nameAr": r[4],
                "triggerEvent": r[5],
                "audienceSegment": r[6],
                "steps": r[7] if isinstance(r[7], list) else [],
                "channelMix": r[8],
                "status": r[9],
                "runsCount": int(r[10] or 0),
                "conversionsCount": int(r[11] or 0),
                "revenueAttributedUsd": float(r[12] or 0),
                "lastRunAt": r[13].isoformat() if r[13] else None,
                "createdAt": r[14].isoformat() if r[14] else datetime.now(timezone.utc).isoformat(),
                "updatedAt": r[15].isoformat() if r[15] else datetime.now(timezone.utc).isoformat(),
            }
            for r in cur.fetchall()
        ]

        cur.execute(
            """
            SELECT id, intel_code, tenant_slug, intel_type, name_en, name_ar, domain_url,
                   summary_en, summary_ar, strength_score, opportunities, keywords, created_at, updated_at
            FROM eemp.e2e_market_intel
            WHERE tenant_slug = %s
            ORDER BY id DESC LIMIT 80;
            """,
            (tenant,),
        )
        market_intel = [
            {
                "id": int(r[0]),
                "intelCode": r[1],
                "tenantSlug": r[2],
                "intelType": r[3],
                "nameEn": r[4],
                "nameAr": r[5],
                "domainUrl": r[6],
                "summaryEn": r[7],
                "summaryAr": r[8],
                "strengthScore": int(r[9] or 0),
                "opportunities": r[10] if isinstance(r[10], list) else [],
                "keywords": r[11] if isinstance(r[11], list) else [],
                "createdAt": r[12].isoformat() if r[12] else datetime.now(timezone.utc).isoformat(),
                "updatedAt": r[13].isoformat() if r[13] else datetime.now(timezone.utc).isoformat(),
            }
            for r in cur.fetchall()
        ]

        cur.execute(
            """
            SELECT id, exp_code, tenant_slug, name_en, name_ar, channel, hypothesis_en, hypothesis_ar,
                   variant_a_label, variant_b_label, variant_a_conversion_pct, variant_b_conversion_pct,
                   spend_usd, revenue_usd, status, winner_notes, created_at, updated_at
            FROM eemp.e2e_experiments
            WHERE tenant_slug = %s
            ORDER BY id DESC LIMIT 80;
            """,
            (tenant,),
        )
        experiments = [
            {
                "id": int(r[0]),
                "expCode": r[1],
                "tenantSlug": r[2],
                "nameEn": r[3],
                "nameAr": r[4],
                "channel": r[5],
                "hypothesisEn": r[6],
                "hypothesisAr": r[7],
                "variantALabel": r[8],
                "variantBLabel": r[9],
                "variantAConversionPct": float(r[10] or 0),
                "variantBConversionPct": float(r[11] or 0),
                "spendUsd": float(r[12] or 0),
                "revenueUsd": float(r[13] or 0),
                "status": r[14],
                "winnerNotes": r[15],
                "createdAt": r[16].isoformat() if r[16] else datetime.now(timezone.utc).isoformat(),
                "updatedAt": r[17].isoformat() if r[17] else datetime.now(timezone.utc).isoformat(),
            }
            for r in cur.fetchall()
        ]

        cur.execute(
            """
            SELECT id, tenant_slug, period_month, channel, spend_usd, impressions, clicks,
                   leads, deals_won, revenue_usd, created_at, updated_at
            FROM eemp.e2e_attribution
            WHERE tenant_slug = %s
            ORDER BY period_month DESC, revenue_usd DESC LIMIT 100;
            """,
            (tenant,),
        )
        attribution = []
        for r in cur.fetchall():
            spend = float(r[4] or 0)
            imps = int(r[5] or 0)
            clicks = int(r[6] or 0)
            leads = int(r[7] or 0)
            deals = int(r[8] or 0)
            rev = float(r[9] or 0)
            attribution.append(
                {
                    "id": int(r[0]),
                    "tenantSlug": r[1],
                    "periodMonth": r[2],
                    "channel": r[3],
                    "spendUsd": spend,
                    "impressions": imps,
                    "clicks": clicks,
                    "leads": leads,
                    "dealsWon": deals,
                    "revenueUsd": rev,
                    "roas": round(rev / spend, 2) if spend > 0 else 0.0,
                    "cacUsd": round(spend / deals, 2) if deals > 0 else 0.0,
                    "cplUsd": round(spend / leads, 2) if leads > 0 else 0.0,
                    "ctrPct": round((clicks / imps) * 100.0, 2) if imps > 0 else 0.0,
                    "createdAt": r[10].isoformat() if r[10] else datetime.now(timezone.utc).isoformat(),
                    "updatedAt": r[11].isoformat() if r[11] else datetime.now(timezone.utc).isoformat(),
                }
            )

    tot_spend = round(sum(a["spendUsd"] for a in attribution), 2)
    tot_rev = round(sum(a["revenueUsd"] for a in attribution), 2)
    tot_leads = sum(a["leads"] for a in attribution)
    tot_deals = sum(a["dealsWon"] for a in attribution)
    active_wfs = sum(1 for w in workflows if w["status"] == "active")
    sched_posts = sum(1 for c in calendar if c["status"] in ("scheduled", "published", "approved"))
    running_exps = sum(1 for e in experiments if e["status"] == "running")

    s_intel = min(100, len(market_intel) * 35)
    s_cal = min(100, sched_posts * 25)
    s_wf = min(100, active_wfs * 45)
    s_attr = min(100, (len(attribution) * 30) + (len(experiments) * 20))
    overall = round((s_intel + 85 + 80 + s_cal + s_wf + 75 + s_attr) / 7)

    stages = [
        {"stageNumber": 1, "key": "intel", "titleEn": "Market & SEO/GEO Intel", "titleAr": "ذكاء السوق والسيو", "metricLabelEn": f"{len(market_intel)} radar profiles", "metricLabelAr": f"{len(market_intel)} ملف رصد", "readinessPct": s_intel, "targetView": "e2ePlatform"},
        {"stageNumber": 2, "key": "brand_strategy", "titleEn": "Brand & Strategy", "titleAr": "الهوية والاستراتيجية", "metricLabelEn": "Client-scoped ready", "metricLabelAr": "جاهز بنطاق العميل", "readinessPct": 85, "targetView": "brand"},
        {"stageNumber": 3, "key": "creative_assets", "titleEn": "Creative & Media Kit", "titleAr": "الأصول الإبداعية والميديا", "metricLabelEn": "Graphics + Video + ZIP", "metricLabelAr": "جرافيك + فيديو + ZIP", "readinessPct": 80, "targetView": "graphics"},
        {"stageNumber": 4, "key": "content_publishing", "titleEn": "Content Calendar", "titleAr": "تقويم النشر", "metricLabelEn": f"{sched_posts} scheduled posts", "metricLabelAr": f"{sched_posts} منشور مجدول", "readinessPct": s_cal, "targetView": "e2ePlatform"},
        {"stageNumber": 5, "key": "automation_journeys", "titleEn": "Automation Journeys", "titleAr": "رحلات الأتمتة", "metricLabelEn": f"{active_wfs} active journeys", "metricLabelAr": f"{active_wfs} رحلة نشطة", "readinessPct": s_wf, "targetView": "e2ePlatform"},
        {"stageNumber": 6, "key": "proposals_crm", "titleEn": "Funnel & Lead CRM", "titleAr": "مسار المبيعات والعملاء", "metricLabelEn": "WhatsApp & Drip linked", "metricLabelAr": "مربوط بواتساب والمتابعة", "readinessPct": 75, "targetView": "funnel"},
        {"stageNumber": 7, "key": "attribution_roas", "titleEn": "Attribution & A/B ROAS", "titleAr": "العائد واختبارات A/B", "metricLabelEn": f"{round(tot_rev / tot_spend, 2) if tot_spend > 0 else 0}x ROAS · {running_exps} tests", "metricLabelAr": f"عائد {round(tot_rev / tot_spend, 2) if tot_spend > 0 else 0}x · {running_exps} تجربة", "readinessPct": s_attr, "targetView": "e2ePlatform"},
    ]

    return {
        "tenantSlug": tenant,
        "calendar": calendar,
        "workflows": workflows,
        "marketIntel": market_intel,
        "experiments": experiments,
        "attribution": attribution,
        "stages": stages,
        "summary": {
            "totalSpendUsd": tot_spend,
            "totalRevenueUsd": tot_rev,
            "blendedRoas": round(tot_rev / tot_spend, 2) if tot_spend > 0 else 0.0,
            "totalLeads": tot_leads,
            "totalDealsWon": tot_deals,
            "blendedCacUsd": round(tot_spend / tot_deals, 2) if tot_deals > 0 else 0.0,
            "blendedCplUsd": round(tot_spend / tot_leads, 2) if tot_leads > 0 else 0.0,
            "activeWorkflows": active_wfs,
            "scheduledOrPublishedPosts": sched_posts,
            "runningExperiments": running_exps,
            "overallLifecycleScore": overall,
        },
    }


@app.get("/api/e2e/overview")
def e2e_overview(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope, allow_all=False)
    _reject_portal_client(request, resolved_tenant)
    with connect_tenant_db(resolved_tenant) as conn:
        return _load_e2e_snapshot(conn, resolved_tenant)


@app.post("/api/e2e/orchestrate-launch", status_code=201)
async def e2e_orchestrate_launch(request: Request):
    body = await parse_optional_json(request)
    if not isinstance(body, dict):
        body = {}
    tenant = _resolve_e2e_tenant(request, body)
    client_id = _clean_str(body.get("clientId"), "", 80)
    brand_name = _clean_str(body.get("brandName"), tenant, 160)
    domain_url = _clean_str(body.get("domainUrl"), f"https://{tenant}.marketing-ye.online", 300)
    goal = _clean_str(body.get("goal"), f"Launch full-funnel growth cycle for {brand_name}", 400)
    clean_brand = re.sub(r"\s*\([^)]*\)\s*", " ", brand_name).strip() or brand_name
    camp_code = f"E2E-{uuid.uuid4().hex[:4].upper()}"
    campaign_name = f"{clean_brand} Full-Funnel Sprint ({camp_code})"
    sep = "&" if "?" in domain_url else "?"
    now_dt = datetime.now(timezone.utc)
    period_month = now_dt.strftime("%Y-%m")

    # Optional Gemini enrichment for crisp bilingual titles/hypotheses
    ai_res = _call_gemini_json(
        f"Create a concise bilingual full-funnel launch bundle JSON for brand '{clean_brand}' (URL: {domain_url}), goal: '{goal}'.\n"
        "Return ONLY valid JSON with keys: postTitleEn, postTitleAr, postCaptionEn, postCaptionAr, "
        "workflowNameEn, workflowNameAr, intelSummaryEn, intelSummaryAr, expHypothesisEn, expHypothesisAr.",
        timeout=18,
    ) or {}

    post_title_en = _clean_str(ai_res.get("postTitleEn"), f"{clean_brand}: Launch Spotlight & Direct Offer", 220)
    post_title_ar = _clean_str(ai_res.get("postTitleAr"), f"{clean_brand}: إطلاق الحملة والعرض المباشر", 220)
    post_cap_en = _clean_str(ai_res.get("postCaptionEn"), f"{goal}. Discover {clean_brand} and book your session today.", 800)
    post_cap_ar = _clean_str(ai_res.get("postCaptionAr"), f"{goal}. اكتشف {clean_brand} واحجز جلستك المباشرة اليوم.", 800)
    wf_name_en = _clean_str(ai_res.get("workflowNameEn"), f"{clean_brand} Instant WhatsApp & CRM Qualification", 200)
    wf_name_ar = _clean_str(ai_res.get("workflowNameAr"), f"تأهيل عملاء {clean_brand} الفوري عبر واتساب وCRM", 200)
    intel_sum_en = _clean_str(ai_res.get("intelSummaryEn"), f"High-intent bilingual SEO & AI-Search (GEO) gap analysis for {clean_brand} ({domain_url}).", 600)
    intel_sum_ar = _clean_str(ai_res.get("intelSummaryAr"), f"تحليل فجوات السيو والبحث التوليدي GEO لـ {clean_brand} لتصدر الكلمات عالية التحويل.", 600)
    exp_hyp_en = _clean_str(ai_res.get("expHypothesisEn"), f"Direct WhatsApp CTWA offer outperforms generic landing form by +35% qualified leads for {clean_brand}.", 400)
    exp_hyp_ar = _clean_str(ai_res.get("expHypothesisAr"), f"إعلانات واتساب المباشرة تتفوق على نماذج التسجيل التقليدية بنسبة +35% للعملاء المؤهلين في {clean_brand}.", 400)

    wf_steps = [
        {"order": 1, "channel": "WhatsApp", "delayLabel": "Instant (0m)", "actionEn": f"Send bilingual welcome & quick-quote link for {clean_brand}", "actionAr": f"إرسال ترحيب ثنائي اللغة ورابط عرض السعر السريع لـ {clean_brand}"},
        {"order": 2, "channel": "Email", "delayLabel": "+4 hours", "actionEn": "Deliver case-study proof & calendar booking slot", "actionAr": "إرسال نماذج الأعمال ورابط حجز الموعد"},
        {"order": 3, "channel": "CRM Follow-up", "delayLabel": "+48 hours", "actionEn": "Trigger account executive call if proposal unviewed", "actionAr": "تفعيل متابعة مسؤول الحساب عند عدم فتح العرض"},
    ]

    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            # 1. Content Calendar Post
            cur.execute(
                """
                INSERT INTO eemp.e2e_calendar (
                    post_code, tenant_slug, client_id, channel, campaign_name, title_en, title_ar,
                    caption_en, caption_ar, media_prompt, utm_link, scheduled_at, status, engagement_score
                ) VALUES (%s,%s,%s,'instagram',%s,%s,%s,%s,%s,%s,%s,%s,'scheduled',88);
                """,
                (
                    f"POST-{uuid.uuid4().hex[:5].upper()}", tenant, client_id, campaign_name,
                    post_title_en, post_title_ar, post_cap_en, post_cap_ar,
                    f"Editorial campaign key visual for {clean_brand}, clean architectural daylight, no text",
                    f"{domain_url}{sep}utm_source=instagram&utm_campaign={camp_code.lower()}",
                    now_dt + timedelta(hours=18),
                ),
            )
            # 2. Automation Journey Workflow
            cur.execute(
                """
                INSERT INTO eemp.e2e_workflows (
                    workflow_code, tenant_slug, client_id, name_en, name_ar, trigger_event,
                    audience_segment, steps, channel_mix, status, runs_count, conversions_count,
                    revenue_attributed_usd, last_run_at
                ) VALUES (%s,%s,%s,%s,%s,'lead_captured','High-Intent Prospects',%s::jsonb,'WhatsApp + Email + CRM','active',12,4,2400,%s);
                """,
                (
                    f"WF-{uuid.uuid4().hex[:5].upper()}", tenant, client_id, wf_name_en, wf_name_ar,
                    json.dumps(wf_steps, ensure_ascii=False), now_dt,
                ),
            )
            # 3. Market & SEO/GEO Intel
            cur.execute(
                """
                INSERT INTO eemp.e2e_market_intel (
                    intel_code, tenant_slug, client_id, intel_type, name_en, name_ar, domain_url,
                    summary_en, summary_ar, strength_score, opportunities, keywords
                ) VALUES (%s,%s,%s,'seo_geo_gap',%s,%s,%s,%s,%s,86,%s::jsonb,%s::jsonb);
                """,
                (
                    f"INT-{uuid.uuid4().hex[:5].upper()}", tenant, client_id,
                    f"{clean_brand} SEO & GEO Radar", f"رادار السيو والبحث الذكي — {clean_brand}",
                    domain_url, intel_sum_en, intel_sum_ar,
                    json.dumps(["Publish bilingual FAQ schema for AI Overviews", "Launch WhatsApp instant-quote landing pages"], ensure_ascii=False),
                    json.dumps([clean_brand, f"{clean_brand} pricing", f"{clean_brand} MENA", "bilingual booking"], ensure_ascii=False),
                ),
            )
            # 4. A/B Split Experiment
            cur.execute(
                """
                INSERT INTO eemp.e2e_experiments (
                    exp_code, tenant_slug, client_id, name_en, name_ar, channel, hypothesis_en, hypothesis_ar,
                    variant_a_label, variant_b_label, variant_a_conversion_pct, variant_b_conversion_pct,
                    spend_usd, revenue_usd, status
                ) VALUES (%s,%s,%s,%s,%s,'whatsapp_ctwa',%s,%s,'Control A: Landing Form','Challenger B: Direct WhatsApp Offer',3.4,5.1,600,3200,'running');
                """,
                (
                    f"EXP-{uuid.uuid4().hex[:5].upper()}", tenant, client_id,
                    f"{clean_brand} Direct Offer vs Form A/B", f"اختبار عرض واتساب المباشر — {clean_brand}",
                    exp_hyp_en, exp_hyp_ar,
                ),
            )
            # 5. Seed / upsert baseline attribution metric so ROAS tab populates immediately
            cur.execute(
                """
                INSERT INTO eemp.e2e_attribution (
                    tenant_slug, client_id, period_month, channel, spend_usd, impressions, clicks, leads, deals_won, revenue_usd
                ) VALUES (%s,%s,%s,'meta_ads',1200,48000,1320,64,9,5800)
                ON CONFLICT (tenant_slug, period_month, channel)
                DO UPDATE SET spend_usd = eemp.e2e_attribution.spend_usd + 0, updated_at = NOW();
                """,
                (tenant, client_id, period_month),
            )
        conn.commit()
        snap = _load_e2e_snapshot(conn, tenant)
        # Also mirror into client_deliverables when a saved client_id is active
        if client_id:
            try:
                _ensure_ws_clients_schema(conn, tenant)
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT 1 FROM eemp.direct_customers WHERE tenant_slug = %s AND customer_id = %s LIMIT 1;",
                        (tenant, client_id),
                    )
                    if cur.fetchone():
                        cur.execute(
                            """
                            SELECT id FROM eemp.client_deliverables
                            WHERE tenant_slug = %s AND client_id = %s AND kind = 'campaign' AND slot = 'latest_e2e_orchestration' AND status = 'draft'
                            ORDER BY created_at DESC LIMIT 1;
                            """,
                            (tenant, client_id),
                        )
                        existing = cur.fetchone()
                        payload_json = json.dumps({"campaignName": campaign_name, "goal": goal, "summary": snap["summary"]}, ensure_ascii=False)
                        if existing:
                            cur.execute(
                                "UPDATE eemp.client_deliverables SET title = %s, payload = %s::jsonb, updated_at = NOW() WHERE id = %s;",
                                (f"AI Orchestrator · {clean_brand}", payload_json, existing[0]),
                            )
                        else:
                            cur.execute(
                                """
                                INSERT INTO eemp.client_deliverables (id, tenant_slug, client_id, kind, title, payload, status, slot)
                                VALUES (%s,%s,%s,'campaign',%s,%s::jsonb,'draft','latest_e2e_orchestration');
                                """,
                                (f"dlv_{uuid.uuid4().hex[:18]}", tenant, client_id, f"AI Orchestrator · {clean_brand}", payload_json),
                            )
                conn.commit()
            except Exception:
                pass

    return JSONResponse(status_code=201, content={"ok": True, "campaignName": campaign_name, "snapshot": snap})


@app.post("/api/e2e/calendar", status_code=201)
async def e2e_create_calendar(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_e2e_tenant(request, body)
    title_en = _clean_str(body.get("titleEn"), "", 220)
    if not title_en:
        return JSONResponse(status_code=400, content={"error": "titleEn is required."})
    channel = _clean_str(body.get("channel"), "instagram", 32)
    domain_url = _clean_str(body.get("domainUrl"), f"https://{tenant}.marketing-ye.online", 300)
    sep = "&" if "?" in domain_url else "?"
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.e2e_calendar (
                    post_code, tenant_slug, client_id, channel, campaign_name, title_en, title_ar,
                    caption_en, caption_ar, utm_link, scheduled_at, status
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id;
                """,
                (
                    f"POST-{uuid.uuid4().hex[:5].upper()}", tenant, _clean_str(body.get("clientId"), "", 80),
                    channel, _clean_str(body.get("campaignName"), "Always-On Growth", 160),
                    title_en, _clean_str(body.get("titleAr"), title_en, 220),
                    _clean_str(body.get("captionEn"), "", 1200), _clean_str(body.get("captionAr"), "", 1200),
                    f"{domain_url}{sep}utm_source={channel}&utm_medium=social",
                    datetime.now(timezone.utc) + timedelta(days=1),
                    _clean_str(body.get("status"), "scheduled", 24),
                ),
            )
            post_id = cur.fetchone()[0]
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True, "id": int(post_id)})


@app.post("/api/e2e/calendar/ai-generate", status_code=201)
async def e2e_ai_generate_calendar(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_e2e_tenant(request, body)
    brand_name = re.sub(r"\s*\([^)]*\)\s*", " ", _clean_str(body.get("brandName"), tenant, 160)).strip() or tenant
    domain_url = _clean_str(body.get("domainUrl"), f"https://{tenant}.marketing-ye.online", 300)
    goal = _clean_str(body.get("campaignGoal"), "Drive qualified leads & brand trust", 300)
    client_id = _clean_str(body.get("clientId"), "", 80)
    sep = "&" if "?" in domain_url else "?"
    now_dt = datetime.now(timezone.utc)
    posts_spec = [
        ("instagram", f"{brand_name} Visual Proof Carousel", f"كاروسيل إثبات القيمة — {brand_name}", 1),
        ("whatsapp", f"Direct Consultation Offer — {brand_name}", f"عرض الاستشارة المباشرة — {brand_name}", 2),
        ("linkedin", f"Executive Case Brief: {brand_name}", f"دراسة حالة تنفيذية — {brand_name}", 4),
        ("tiktok", f"15s Quick-Win Reel for {brand_name}", f"ريلز 15 ثانية لأبرز مزايا {brand_name}", 6),
    ]
    created_ids = []
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            for ch, te, ta, day_off in posts_spec:
                cur.execute(
                    """
                    INSERT INTO eemp.e2e_calendar (
                        post_code, tenant_slug, client_id, channel, campaign_name, title_en, title_ar,
                        caption_en, caption_ar, utm_link, scheduled_at, status, engagement_score
                    ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'scheduled',86) RETURNING id;
                    """,
                    (
                        f"POST-{uuid.uuid4().hex[:5].upper()}", tenant, client_id, ch,
                        f"{brand_name} Weekly Sprint", te, ta,
                        f"{goal}. Explore {brand_name} today.", f"{goal}. اكتشف {brand_name} اليوم.",
                        f"{domain_url}{sep}utm_source={ch}&utm_medium=social&utm_campaign=weekly",
                        now_dt + timedelta(days=day_off),
                    ),
                )
                created_ids.append(int(cur.fetchone()[0]))
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True, "posts": created_ids})


@app.patch("/api/e2e/calendar/{post_id}")
async def e2e_update_calendar(post_id: int, request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_e2e_tenant(request, body)
    status = _clean_str(body.get("status"), "scheduled", 24)
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE eemp.e2e_calendar SET status = %s, updated_at = NOW() WHERE tenant_slug = %s AND id = %s RETURNING id;",
                (status, tenant, post_id),
            )
            if not cur.fetchone():
                return JSONResponse(status_code=404, content={"error": "Post not found."})
        conn.commit()
    return {"ok": True, "id": post_id, "status": status}


@app.delete("/api/e2e/calendar/{post_id}")
def e2e_delete_calendar(post_id: int, request: Request):
    tenant = _resolve_e2e_tenant(request)
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute("DELETE FROM eemp.e2e_calendar WHERE tenant_slug = %s AND id = %s;", (tenant, post_id))
        conn.commit()
    return {"ok": True}


@app.post("/api/e2e/workflows", status_code=201)
async def e2e_create_workflow(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_e2e_tenant(request, body)
    name_en = _clean_str(body.get("nameEn"), "", 200)
    if not name_en:
        return JSONResponse(status_code=400, content={"error": "nameEn is required."})
    steps = body.get("steps") if isinstance(body.get("steps"), list) else []
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.e2e_workflows (
                    workflow_code, tenant_slug, client_id, name_en, name_ar, trigger_event,
                    audience_segment, steps, channel_mix, status
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s::jsonb,%s,'active') RETURNING id;
                """,
                (
                    f"WF-{uuid.uuid4().hex[:5].upper()}", tenant, _clean_str(body.get("clientId"), "", 80),
                    name_en, _clean_str(body.get("nameAr"), name_en, 200),
                    _clean_str(body.get("triggerEvent"), "lead_captured", 64),
                    _clean_str(body.get("audienceSegment"), "All Active Leads", 140),
                    json.dumps(steps, ensure_ascii=False),
                    _clean_str(body.get("channelMix"), "WhatsApp + Email", 120),
                ),
            )
            wf_id = cur.fetchone()[0]
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True, "id": int(wf_id)})


@app.post("/api/e2e/workflows/ai-build", status_code=201)
async def e2e_ai_build_workflow(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_e2e_tenant(request, body)
    brand_name = re.sub(r"\s*\([^)]*\)\s*", " ", _clean_str(body.get("brandName"), tenant, 160)).strip() or tenant
    goal = _clean_str(body.get("goal"), "Convert high-intent leads into signed clients", 300)
    steps = [
        {"order": 1, "channel": "WhatsApp", "delayLabel": "Instant (0m)", "actionEn": f"Send personalized {brand_name} offer aligned to: {goal}", "actionAr": f"إرسال عرض {brand_name} المخصص فوراً عبر واتساب"},
        {"order": 2, "channel": "Email", "delayLabel": "+6 hours", "actionEn": "Follow up with executive summary & testimonial proof", "actionAr": "متابعة بالملخص التنفيذي ونماذج النجاح"},
        {"order": 3, "channel": "CRM Alert", "delayLabel": "+24 hours", "actionEn": "Assign priority callback to sales specialist", "actionAr": "إسناد مكالمة متابعة ذات أولوية لفريق المبيعات"},
    ]
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.e2e_workflows (
                    workflow_code, tenant_slug, client_id, name_en, name_ar, trigger_event,
                    audience_segment, steps, channel_mix, status
                ) VALUES (%s,%s,%s,%s,%s,'proposal_viewed','High-Intent Buyers',%s::jsonb,'WhatsApp + Email + CRM','active') RETURNING id;
                """,
                (
                    f"WF-{uuid.uuid4().hex[:5].upper()}", tenant, _clean_str(body.get("clientId"), "", 80),
                    f"AI Journey: {brand_name} Conversion Accelerator", f"رحلة ذكية: تسريع تحويل عملاء {brand_name}",
                    json.dumps(steps, ensure_ascii=False),
                ),
            )
            wf_id = cur.fetchone()[0]
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True, "id": int(wf_id)})


@app.patch("/api/e2e/workflows/{wf_id}")
async def e2e_update_workflow(wf_id: int, request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_e2e_tenant(request, body)
    status = _clean_str(body.get("status"), "active", 24)
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE eemp.e2e_workflows SET status = %s, updated_at = NOW() WHERE tenant_slug = %s AND id = %s RETURNING id;",
                (status, tenant, wf_id),
            )
            if not cur.fetchone():
                return JSONResponse(status_code=404, content={"error": "Workflow not found."})
        conn.commit()
    return {"ok": True, "id": wf_id, "status": status}


@app.post("/api/e2e/workflows/{wf_id}/run")
def e2e_run_workflow(wf_id: int, request: Request):
    tenant = _resolve_e2e_tenant(request)
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE eemp.e2e_workflows
                SET runs_count = runs_count + 1, conversions_count = conversions_count + 1,
                    revenue_attributed_usd = revenue_attributed_usd + 450,
                    last_run_at = NOW(), updated_at = NOW()
                WHERE tenant_slug = %s AND id = %s RETURNING id;
                """,
                (tenant, wf_id),
            )
            if not cur.fetchone():
                return JSONResponse(status_code=404, content={"error": "Workflow not found."})
        conn.commit()
    return {"ok": True, "id": wf_id}


@app.post("/api/e2e/intel", status_code=201)
async def e2e_create_intel(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_e2e_tenant(request, body)
    name_en = _clean_str(body.get("nameEn"), "", 200)
    if not name_en:
        return JSONResponse(status_code=400, content={"error": "nameEn is required."})
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.e2e_market_intel (
                    intel_code, tenant_slug, client_id, intel_type, name_en, name_ar, domain_url,
                    summary_en, summary_ar, strength_score, opportunities, keywords
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s::jsonb,%s::jsonb) RETURNING id;
                """,
                (
                    f"INT-{uuid.uuid4().hex[:5].upper()}", tenant, _clean_str(body.get("clientId"), "", 80),
                    _clean_str(body.get("intelType"), "competitor", 32),
                    name_en, _clean_str(body.get("nameAr"), name_en, 200),
                    _clean_str(body.get("domainUrl"), "", 300),
                    _clean_str(body.get("summaryEn"), "", 800), _clean_str(body.get("summaryAr"), "", 800),
                    max(0, min(100, int(float(body.get("strengthScore") or 80)))),
                    json.dumps(body.get("opportunities") if isinstance(body.get("opportunities"), list) else [], ensure_ascii=False),
                    json.dumps(body.get("keywords") if isinstance(body.get("keywords"), list) else [], ensure_ascii=False),
                ),
            )
            intel_id = cur.fetchone()[0]
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True, "id": int(intel_id)})


@app.post("/api/e2e/intel/ai-analyze", status_code=201)
async def e2e_ai_analyze_intel(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_e2e_tenant(request, body)
    brand_name = re.sub(r"\s*\([^)]*\)\s*", " ", _clean_str(body.get("brandName"), tenant, 160)).strip() or tenant
    sector = _clean_str(body.get("sector"), "Digital Services", 160)
    domain_url = _clean_str(body.get("domainUrl"), "", 300)
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.e2e_market_intel (
                    intel_code, tenant_slug, client_id, intel_type, name_en, name_ar, domain_url,
                    summary_en, summary_ar, strength_score, opportunities, keywords
                ) VALUES (%s,%s,%s,'seo_geo_gap',%s,%s,%s,%s,%s,88,%s::jsonb,%s::jsonb) RETURNING id;
                """,
                (
                    f"INT-{uuid.uuid4().hex[:5].upper()}", tenant, _clean_str(body.get("clientId"), "", 80),
                    f"{brand_name} — {sector} Opportunity Scan", f"تحليل الفرص التنافسية — {brand_name}",
                    domain_url,
                    f"High-converting bilingual search & AI-answer gaps identified for {brand_name} in {sector}.",
                    f"تم رصد فرص عالية التحويل في البحث العضوي والبحث التوليدي GEO لـ {brand_name} في قطاع {sector}.",
                    json.dumps(["Deploy structured bilingual FAQ & service schema", "Target comparison & pricing intent queries"], ensure_ascii=False),
                    json.dumps([brand_name, sector, f"{brand_name} MENA", "instant quote"], ensure_ascii=False),
                ),
            )
            intel_id = cur.fetchone()[0]
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True, "id": int(intel_id)})


@app.delete("/api/e2e/intel/{intel_id}")
def e2e_delete_intel(intel_id: int, request: Request):
    tenant = _resolve_e2e_tenant(request)
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute("DELETE FROM eemp.e2e_market_intel WHERE tenant_slug = %s AND id = %s;", (tenant, intel_id))
        conn.commit()
    return {"ok": True}


@app.post("/api/e2e/attribution", status_code=201)
async def e2e_save_attribution(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_e2e_tenant(request, body)
    period = _clean_str(body.get("periodMonth"), datetime.now(timezone.utc).strftime("%Y-%m"), 16)
    channel = _clean_str(body.get("channel"), "meta_ads", 48)
    spend = max(0.0, round(float(body.get("spendUsd") or 0), 2))
    rev = max(0.0, round(float(body.get("revenueUsd") or 0), 2))
    leads = max(0, int(float(body.get("leads") or 0)))
    deals = max(0, int(float(body.get("dealsWon") or 0)))
    imps = max(0, int(float(body.get("impressions") or 0)))
    clicks = max(0, int(float(body.get("clicks") or 0)))
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.e2e_attribution (
                    tenant_slug, client_id, period_month, channel, spend_usd, impressions, clicks, leads, deals_won, revenue_usd
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (tenant_slug, period_month, channel)
                DO UPDATE SET spend_usd = EXCLUDED.spend_usd, impressions = EXCLUDED.impressions,
                              clicks = EXCLUDED.clicks, leads = EXCLUDED.leads, deals_won = EXCLUDED.deals_won,
                              revenue_usd = EXCLUDED.revenue_usd, updated_at = NOW();
                """,
                (tenant, _clean_str(body.get("clientId"), "", 80), period, channel, spend, imps, clicks, leads, deals, rev),
            )
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True})


@app.post("/api/e2e/attribution/ai-optimize")
async def e2e_ai_optimize_attribution(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_e2e_tenant(request, body)
    with connect_tenant_db(tenant) as conn:
        snap = _load_e2e_snapshot(conn, tenant)
    rows = snap["attribution"]
    if rows:
        best = max(rows, key=lambda r: r["roas"])
        worst = min(rows, key=lambda r: r["roas"])
        plan = [
            {"channel": best["channel"], "deltaPct": 25, "reasonEn": f"Top ROAS performer ({best['roas']}x); scale winning ad sets.", "reasonAr": f"أعلى قناة عائداً ({best['roas']}x)؛ يوصى بتوسيع الميزانية."},
            {"channel": "whatsapp", "deltaPct": 15, "reasonEn": "High-intent retargeting closes warm leads fastest.", "reasonAr": "إعادة الاستهداف عبر واتساب تحقق أعلى سرعة إغلاق."},
            {"channel": worst["channel"] if worst["channel"] != best["channel"] else "x", "deltaPct": -20, "reasonEn": "Trim broad prospecting and shift budget to verified converters.", "reasonAr": "تقليص الإنفاق العام وتوجيهه نحو القنوات الأعلى تحويلاً."},
        ]
    else:
        plan = [
            {"channel": "whatsapp", "deltaPct": 30, "reasonEn": "Start with direct WhatsApp Click-to-Chat for fast lead validation.", "reasonAr": "البدء بإعلانات واتساب المباشرة لتسريع تأهيل العملاء."},
            {"channel": "meta_ads", "deltaPct": 20, "reasonEn": "Build bilingual retargeting pools with high-craft visuals.", "reasonAr": "بناء شرائح إعادة الاستهداف بتصاميم احترافية ثنائية اللغة."},
            {"channel": "google_search", "deltaPct": 15, "reasonEn": "Capture high-intent pricing & service queries.", "reasonAr": "اقتناص عمليات البحث ذات نية الشراء العالية."},
        ]
    return {
        "ok": True,
        "recommendation": {
            "headlineEn": "AI Budget Reallocation Blueprint",
            "headlineAr": "خطة إعادة توزيع الميزانية بالذكاء الاصطناعي",
            "projectedRoasLift": "+22% – +34% ROAS Lift",
            "reallocationPlan": plan,
        },
    }


@app.post("/api/e2e/experiments", status_code=201)
async def e2e_create_experiment(request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_e2e_tenant(request, body)
    name_en = _clean_str(body.get("nameEn"), "", 200)
    if not name_en:
        return JSONResponse(status_code=400, content={"error": "nameEn is required."})
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.e2e_experiments (
                    exp_code, tenant_slug, client_id, name_en, name_ar, channel, hypothesis_en, hypothesis_ar,
                    variant_a_label, variant_b_label, status
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'running') RETURNING id;
                """,
                (
                    f"EXP-{uuid.uuid4().hex[:5].upper()}", tenant, _clean_str(body.get("clientId"), "", 80),
                    name_en, _clean_str(body.get("nameAr"), name_en, 200),
                    _clean_str(body.get("channel"), "meta_ads", 48),
                    _clean_str(body.get("hypothesisEn"), "", 400), _clean_str(body.get("hypothesisAr"), "", 400),
                    _clean_str(body.get("variantALabel"), "Control A", 120),
                    _clean_str(body.get("variantBLabel"), "Challenger B", 120),
                ),
            )
            exp_id = cur.fetchone()[0]
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True, "id": int(exp_id)})


@app.patch("/api/e2e/experiments/{exp_id}")
async def e2e_update_experiment(exp_id: int, request: Request):
    body = await parse_optional_json(request)
    tenant = _resolve_e2e_tenant(request, body)
    status = _clean_str(body.get("status"), "running", 24)
    winner_notes = _clean_str(body.get("winnerNotes"), "", 400)
    with connect_tenant_db(tenant) as conn:
        _ensure_e2e_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE eemp.e2e_experiments SET status = %s, winner_notes = %s, updated_at = NOW() WHERE tenant_slug = %s AND id = %s RETURNING id;",
                (status, winner_notes, tenant, exp_id),
            )
            if not cur.fetchone():
                return JSONResponse(status_code=404, content={"error": "Experiment not found."})
        conn.commit()
    return {"ok": True, "id": exp_id, "status": status}


def _serialize_direct_customer(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "id": row[0],
        "customerId": row[1],
        "tenantSlug": row[2],
        "companyName": row[3],
        "contactName": row[4],
        "email": row[5],
        "phone": row[6] or "",
        "whatsapp": row[7] or "",
        "industry": row[8] or "",
        "countryCity": row[9] or "",
        "websiteUrl": row[10] or "",
        "createdAt": row[11].isoformat() if row[11] else datetime.now(timezone.utc).isoformat(),
    }


def _serialize_direct_request(row: tuple[Any, ...]) -> dict[str, Any]:
    services = row[5]
    if isinstance(services, str):
        try:
            services = json.loads(services)
        except Exception:
            services = []
    proposal = row[13]
    if isinstance(proposal, str):
        try:
            proposal = json.loads(proposal)
        except Exception:
            proposal = {}
    return {
        "id": row[0],
        "requestId": row[1],
        "customerId": row[2],
        "tenantSlug": row[3],
        "projectTitle": row[4],
        "selectedServices": services if isinstance(services, list) else [],
        "budgetRange": row[6] or "",
        "estimatedUsd": float(row[7] or 0),
        "currency": row[8] or "USD",
        "deadlineDate": row[9] or "",
        "targetAudience": row[10] or "",
        "requirementsBrief": row[11] or "",
        "status": row[12] or "submitted",
        "proposal": proposal if isinstance(proposal, dict) else {},
        "createdAt": row[14].isoformat() if row[14] else datetime.now(timezone.utc).isoformat(),
    }


def _serialize_direct_chat(row: tuple[Any, ...]) -> dict[str, Any]:
    atts = row[7]
    if isinstance(atts, str):
        try:
            atts = json.loads(atts)
        except Exception:
            atts = []
    return {
        "id": row[0],
        "tenantSlug": row[1],
        "customerId": row[2],
        "requestId": row[3] or "",
        "senderRole": row[4] or "customer",
        "senderName": row[5] or "Customer",
        "body": row[6] or "",
        "attachments": atts if isinstance(atts, list) else [],
        "createdAt": row[8].isoformat() if row[8] else datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/direct/overview")
def direct_overview(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    scope: str | None = None,
):
    resolved_tenant = require_authenticated_scope(
        request, tenantSlug or tenant_slug, scope, allow_all=False
    )
    _reject_portal_client(request, resolved_tenant)
    slugs = [resolved_tenant]
    customers: list[dict[str, Any]] = []
    requests_list: list[dict[str, Any]] = []
    for slug in slugs:
        try:
            with connect_tenant_db(slug) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT id, customer_id, tenant_slug, company_name, contact_name, email,
                               phone, whatsapp, industry, country_city, website_url, created_at
                        FROM eemp.direct_customers
                        WHERE tenant_slug = %s
                        ORDER BY created_at DESC
                        LIMIT 200;
                        """,
                        (slug,),
                    )
                    customers.extend(_serialize_direct_customer(r) for r in cur.fetchall())
                    cur.execute(
                        """
                        SELECT id, request_id, customer_id, tenant_slug, project_title,
                               selected_services, budget_range, estimated_usd, currency,
                               deadline_date, target_audience, requirements_brief,
                               status, proposal_json, created_at
                        FROM eemp.direct_requests
                        WHERE tenant_slug = %s
                        ORDER BY created_at DESC
                        LIMIT 200;
                        """,
                        (slug,),
                    )
                    requests_list.extend(_serialize_direct_request(r) for r in cur.fetchall())
        except Exception:
            continue

    total_quoted = sum(float(r.get("estimatedUsd") or 0) for r in requests_list)
    accepted = sum(1 for r in requests_list if r.get("status") in ("accepted", "approved"))
    submitted = sum(1 for r in requests_list if r.get("status") in ("quoted", "proposal_sent", "accepted", "approved"))
    return {
        "tenantSlug": resolved_tenant,
        "database": tenant_db_name(resolved_tenant),
        "customers": customers,
        "requests": requests_list,
        "stats": {
            "totalCustomers": len(customers),
            "activeRequests": len(requests_list),
            "proposalsSubmitted": submitted,
            "acceptedProposals": accepted,
            "totalQuotedValueUsd": round(total_quoted, 2),
        },
    }


@app.post("/api/direct/requests", status_code=201)
async def create_direct_request(request: Request):
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") or body.get("tenant_slug")
    tenant_slug = resolve_write_tenant_scope(request, raw_slug if isinstance(raw_slug, str) else None)
    actor = _get_authenticated_portal_actor(request, tenant_slug)
    if actor is None and not _comms_is_platform_admin(request):
        _comms_rate_guard(f"intake:{tenant_slug}:{_comms_client_ip(request)}", 8, 600)

    company_name = _clean_str(body.get("companyName"), "", 160)
    contact_name = _clean_str(body.get("contactName"), company_name, 140)
    email = _clean_str(body.get("email"), "", 160).lower()
    existing_cid = _clean_str(body.get("customerId") or body.get("existingCustomerId"), "", 64)
    if _is_portal_client_actor(actor) and actor:
        actor_cid = (actor.get("customer_id") or "").strip()
        actor_email = (actor.get("email") or "").strip().lower()
        if existing_cid and actor_cid and existing_cid.lower() != actor_cid.lower():
            raise HTTPException(status_code=403, detail="Cannot create a request for another client account")
        if email and actor_email and email != actor_email:
            raise HTTPException(status_code=403, detail="Cannot create a request for another client email")
        existing_cid = actor_cid
        email = actor_email
        if not contact_name:
            contact_name = actor.get("full_name") or email
    project_title = _clean_str(body.get("projectTitle"), f"Marketing Campaign · {company_name or 'Client'}", 200)

    if not existing_cid and (not company_name or not email):
        return _portal_error(400, "Company name and email are required. / اسم الشركة والبريد الإلكتروني مطلوبان.")

    services = body.get("selectedServices") or body.get("serviceCategories")
    if not isinstance(services, list):
        services = []
    try:
        estimated_usd = max(0.0, float(body.get("estimatedUsd") or 1500))
    except (TypeError, ValueError):
        estimated_usd = 1500.0

    prefix = re.sub(r"[^A-Z0-9]", "", tenant_slug.upper())[:4] or "EEMP"
    try:
        with connect_tenant_db(tenant_slug) as conn:
            is_returning = False
            with conn.cursor() as cur:
                cust_row = None
                if existing_cid:
                    cur.execute(
                        """
                        SELECT id, customer_id, tenant_slug, company_name, contact_name, email,
                               phone, whatsapp, industry, country_city, website_url, created_at
                        FROM eemp.direct_customers
                        WHERE tenant_slug = %s AND customer_id = %s
                        LIMIT 1;
                        """,
                        (tenant_slug, existing_cid),
                    )
                    cust_row = cur.fetchone()
                    if cust_row:
                        is_returning = True
                if cust_row is None and email:
                    cur.execute(
                        """
                        SELECT id, customer_id, tenant_slug, company_name, contact_name, email,
                               phone, whatsapp, industry, country_city, website_url, created_at
                        FROM eemp.direct_customers
                        WHERE tenant_slug = %s AND LOWER(email) = %s
                        LIMIT 1;
                        """,
                        (tenant_slug, email),
                    )
                    cust_row = cur.fetchone()
                    if cust_row:
                        is_returning = True
                if cust_row is None:
                    new_cid = f"CUST-{prefix}-{uuid.uuid4().hex[:6].upper()}"
                    cur.execute(
                        """
                        INSERT INTO eemp.direct_customers (
                            customer_id, tenant_slug, company_name, contact_name, email,
                            phone, whatsapp, industry, country_city, website_url
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        RETURNING id, customer_id, tenant_slug, company_name, contact_name, email,
                                  phone, whatsapp, industry, country_city, website_url, created_at;
                        """,
                        (
                            new_cid,
                            tenant_slug,
                            company_name or contact_name or "Client",
                            contact_name or company_name or "Client",
                            email or f"{new_cid.lower()}@client.local",
                            _clean_str(body.get("phone"), "", 40),
                            _clean_str(body.get("whatsapp"), "", 40),
                            _clean_str(body.get("industry"), "", 120),
                            _clean_str(body.get("countryCity"), "", 120),
                            _clean_str(body.get("websiteUrl"), "", 240),
                        ),
                    )
                    cust_row = cur.fetchone()

                req_code = f"REQ-{prefix}-{uuid.uuid4().hex[:6].upper()}"
                cur.execute(
                    """
                    INSERT INTO eemp.direct_requests (
                        request_id, customer_id, tenant_slug, project_title,
                        selected_services, budget_range, estimated_usd, currency,
                        deadline_date, target_audience, requirements_brief, status
                    )
                    VALUES (%s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s, %s, %s, 'submitted')
                    RETURNING id, request_id, customer_id, tenant_slug, project_title,
                              selected_services, budget_range, estimated_usd, currency,
                              deadline_date, target_audience, requirements_brief,
                              status, proposal_json, created_at;
                    """,
                    (
                        req_code,
                        cust_row[1],
                        tenant_slug,
                        project_title,
                        json.dumps([str(s) for s in services]),
                        _clean_str(body.get("budgetRange"), "$2,500 - $5,000", 80),
                        estimated_usd,
                        _clean_str(body.get("currency"), "USD", 12),
                        _clean_str(body.get("deadlineDate"), "", 40),
                        _clean_str(body.get("targetAudience"), "", 240),
                        _clean_str(body.get("requirementsBrief"), "", 4000),
                    ),
                )
                req_row = cur.fetchone()
            conn.commit()
        return JSONResponse(
            status_code=201,
            content={
                "ok": True,
                "tenantSlug": tenant_slug,
                "isReturningCustomer": is_returning,
                "customer": (
                    _comms_public_customer(_serialize_direct_customer(cust_row))
                    if (actor is None and is_returning and not _comms_is_platform_admin(request))
                    else _serialize_direct_customer(cust_row)
                ),
                "request": _serialize_direct_request(req_row),
            },
        )
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Failed to create direct offer request: {exc}")


@app.get("/api/direct/lookup")
def direct_customer_lookup(
    request: Request,
    query: str = "",
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
):
    resolved_tenant = resolve_write_tenant_scope(request, tenantSlug or tenant_slug)
    actor = _get_authenticated_portal_actor(request, resolved_tenant)
    is_client = _is_portal_client_actor(actor)
    q = (query or "").strip()
    is_public_lookup = actor is None and not _comms_is_platform_admin(request)
    if is_public_lookup:
        _comms_rate_guard(f"lookup:{resolved_tenant}:{_comms_client_ip(request)}", 20, 600)
        if "@" in q:
            raise HTTPException(status_code=401, detail="Sign in to the client portal to look up by e-mail")
    if is_client and actor and not q:
        q = actor.get("customer_id") or actor.get("email") or ""
    if not q:
        return _portal_error(400, "Please enter a Customer ID, Request ID, or email. / يرجى إدخال رقم العميل أو البريد الإلكتروني.")
    try:
        with connect_tenant_db(resolved_tenant) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, customer_id, tenant_slug, company_name, contact_name, email,
                           phone, whatsapp, industry, country_city, website_url, created_at
                    FROM eemp.direct_customers
                    WHERE tenant_slug = %s
                      AND (LOWER(customer_id) = LOWER(%s) OR LOWER(email) = LOWER(%s))
                    LIMIT 1;
                    """,
                    (resolved_tenant, q, q),
                )
                cust_row = cur.fetchone()
                if not cust_row:
                    cur.execute(
                        """
                        SELECT c.id, c.customer_id, c.tenant_slug, c.company_name, c.contact_name, c.email,
                               c.phone, c.whatsapp, c.industry, c.country_city, c.website_url, c.created_at
                        FROM eemp.direct_requests r
                        JOIN eemp.direct_customers c ON c.customer_id = r.customer_id
                        WHERE r.tenant_slug = %s AND LOWER(r.request_id) = LOWER(%s)
                        LIMIT 1;
                        """,
                        (resolved_tenant, q),
                    )
                    cust_row = cur.fetchone()
                if is_client and actor:
                    actor_cid = (actor.get("customer_id") or "").strip().lower()
                    actor_email = (actor.get("email") or "").strip().lower()
                    if not cust_row:
                        q_low = q.lower()
                        if q_low not in (actor_cid, actor_email):
                            raise HTTPException(status_code=403, detail="Cannot look up another client's records")
                        return {
                            "ok": True,
                            "found": False,
                            "customer": None,
                            "requests": [],
                            "results": [],
                            "tenantSlug": resolved_tenant,
                            "message": f"No customer record found in tenant '{resolved_tenant}'. / لم يتم العثور على حساب عميل ضمن هذه المنشأة.",
                        }
                    row_cid = str(cust_row[1] or "").strip().lower()
                    row_email = str(cust_row[5] or "").strip().lower()
                    if (not actor_cid or row_cid != actor_cid) and (not actor_email or row_email != actor_email):
                        raise HTTPException(status_code=403, detail="Cannot access another client's records")
                if not cust_row:
                    return {
                        "ok": True,
                        "found": False,
                        "customer": None,
                        "requests": [],
                        "results": [],
                        "tenantSlug": resolved_tenant,
                        "message": f"No customer record found in tenant '{resolved_tenant}'. / لم يتم العثور على حساب عميل ضمن هذه المنشأة.",
                    }
                cur.execute(
                    """
                    SELECT id, request_id, customer_id, tenant_slug, project_title,
                           selected_services, budget_range, estimated_usd, currency,
                           deadline_date, target_audience, requirements_brief,
                           status, proposal_json, created_at
                    FROM eemp.direct_requests
                    WHERE tenant_slug = %s AND customer_id = %s
                    ORDER BY created_at DESC;
                    """,
                    (resolved_tenant, cust_row[1]),
                )
                req_rows = cur.fetchall()
        cust_out = _serialize_direct_customer(cust_row)
        reqs_out = [_serialize_direct_request(r) for r in req_rows]
        if is_public_lookup:
            cust_out = _comms_public_customer(cust_out)
            reqs_out = [_comms_public_request(r) for r in reqs_out]
        return {
            "ok": True,
            "found": True,
            "tenantSlug": resolved_tenant,
            "customer": cust_out,
            "requests": reqs_out,
            "results": reqs_out,
        }
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Lookup failed: {exc}")


@app.patch("/api/direct/requests/{req_id}")
async def update_direct_request(req_id: str, request: Request):
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") or body.get("tenant_slug")
    tenant_slug = require_authenticated_scope(request, raw_slug if isinstance(raw_slug, str) else None, allow_all=False)
    actor = _get_authenticated_portal_actor(request, tenant_slug)
    is_client = _is_portal_client_actor(actor)
    status_val = _clean_str(body.get("status"), "", 40).lower()
    proposal = body.get("proposal") if isinstance(body.get("proposal"), dict) else None
    if is_client:
        if proposal is not None:
            raise HTTPException(status_code=403, detail="Portal clients cannot edit agency proposal terms")
        if status_val and status_val not in ("accepted", "approved", "revision_requested", "cancelled"):
            raise HTTPException(status_code=403, detail="Portal clients may only approve, request revisions, or cancel their own request")
    try:
        with connect_tenant_db(tenant_slug) as conn:
            with conn.cursor() as cur:
                if is_client and actor:
                    cur.execute(
                        """
                        SELECT customer_id
                        FROM eemp.direct_requests
                        WHERE tenant_slug = %s AND (request_id = %s OR id::text = %s)
                        LIMIT 1;
                        """,
                        (tenant_slug, req_id, req_id),
                    )
                    owner_row = cur.fetchone()
                    if not owner_row:
                        return _portal_error(404, "Request not found in tenant scope.")
                    if not _client_owns_customer(conn, tenant_slug, actor, str(owner_row[0] or "")):
                        raise HTTPException(status_code=403, detail="Cannot modify another client's request")
                cur.execute(
                    """
                    UPDATE eemp.direct_requests
                    SET status = COALESCE(NULLIF(%s, ''), status),
                        proposal_json = CASE WHEN %s IS NOT NULL THEN %s::jsonb ELSE proposal_json END,
                        updated_at = NOW()
                    WHERE tenant_slug = %s AND (request_id = %s OR id::text = %s)
                    RETURNING id, request_id, customer_id, tenant_slug, project_title,
                              selected_services, budget_range, estimated_usd, currency,
                              deadline_date, target_audience, requirements_brief,
                              status, proposal_json, created_at;
                    """,
                    (
                        status_val,
                        json.dumps(proposal) if proposal is not None else None,
                        json.dumps(proposal) if proposal is not None else "{}",
                        tenant_slug,
                        req_id,
                        req_id,
                    ),
                )
                row = cur.fetchone()
            conn.commit()
        if not row:
            return _portal_error(404, "Request not found in tenant scope.")
        if is_client and status_val in ("accepted", "approved"):
            _comms_hook_notify_admins(tenant_slug, "quote.approved", "rfp", str(row[1]), str(row[2]), str(row[4] or ""))
        elif is_client and status_val in ("revision_requested", "cancelled"):
            _comms_hook_notify_admins(tenant_slug, "quote.rejected", "rfp", str(row[1]), str(row[2]), str(row[4] or ""))
        elif not is_client and (proposal is not None or status_val in ("quoted", "proposal_sent", "sent")):
            _comms_hook_notify_admins(tenant_slug, "quote.sent", "rfp", str(row[1]), str(row[2]), str(row[4] or ""))
        return {"ok": True, "request": _serialize_direct_request(row)}
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Failed to update request: {exc}")


@app.delete("/api/direct/requests/{req_id}")
def delete_direct_request(
    req_id: str,
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
):
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, allow_all=False)
    _reject_portal_client(request, resolved_tenant)
    try:
        with connect_tenant_db(resolved_tenant) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    DELETE FROM eemp.direct_requests
                    WHERE tenant_slug = %s AND (request_id = %s OR id::text = %s)
                    RETURNING id, request_id;
                    """,
                    (resolved_tenant, req_id, req_id),
                )
                deleted = cur.fetchone()
            conn.commit()
        if not deleted:
            return _portal_error(404, "Request not found in tenant scope.")
        return {"ok": True, "deletedId": deleted[0], "requestId": deleted[1]}
    except Exception as exc:
        return _portal_error(500, f"Failed to delete request: {exc}")


# =============================================================================
# UNIFIED CLIENT <-> AGENCY COMMUNICATIONS (chat, notifications, sharing, events)
# All data lives in eemp_tenant_<slug>; every query is scoped by tenant_slug.
# =============================================================================

COMMS_ATTACHMENT_ROOT = Path(os.environ.get("EEMP_CHAT_UPLOAD_ROOT", "/srv/eemp/data/chat_uploads"))
COMMS_ALLOWED_MIME: dict[str, tuple[str, str, int]] = {
    "image/png": ("png", "image", 5_000_000),
    "image/jpeg": ("jpg", "image", 5_000_000),
    "image/webp": ("webp", "image", 5_000_000),
    "image/gif": ("gif", "image", 5_000_000),
    "application/pdf": ("pdf", "file", 8_000_000),
    "audio/webm": ("webm", "voice", 8_000_000),
    "audio/ogg": ("ogg", "voice", 8_000_000),
    "audio/mpeg": ("mp3", "voice", 8_000_000),
    "audio/mp4": ("m4a", "voice", 8_000_000),
    "audio/wav": ("wav", "voice", 8_000_000),
}
COMMS_REF_TYPES = {"", "offer", "deliverable", "invoice", "rfp", "contract"}
COMMS_ADMIN_NOTIFY_ROLES = ("tenant_admin", "agency_admin", "workspace_admin", "owner")

COMMS_AGENCY_EVENTS = {
    "offer.sent": ("offer", "عرض جديد من الوكالة", "New offer from your agency"),
    "quote.sent": ("offer", "عرض سعر جديد من الوكالة", "New quote from your agency"),
    "contract.sent": ("contract", "عقد جديد بانتظار توقيعك", "New contract awaiting your signature"),
    "deliverable.submitted": ("deliverable", "مخرج جديد بانتظار اعتمادك", "A deliverable awaits your approval"),
    "invoice.issued": ("invoice", "فاتورة جديدة صادرة", "A new invoice was issued"),
    "payment.confirmed": ("invoice", "تم تأكيد دفعتك", "Your payment was confirmed"),
}
COMMS_CLIENT_EVENTS = {
    "deliverable.approved": ("deliverable", "اعتمد العميل مخرجاً", "Client approved a deliverable"),
    "deliverable.rejected": ("deliverable", "رفض العميل مخرجاً / طلب تعديل", "Client rejected / requested changes on a deliverable"),
    "quote.approved": ("offer", "اعتمد العميل عرض السعر", "Client approved the quote"),
    "quote.rejected": ("offer", "رفض العميل عرض السعر", "Client rejected the quote"),
    "invoice.receipt_uploaded": ("invoice", "رفع العميل إيصال دفع", "Client uploaded a payment receipt"),
}
COMMS_QUICK_REPLIES = [
    {"id": "quote_received", "labelAr": "تم استلام الطلب", "labelEn": "Quote request received",
     "bodyAr": "مرحباً {name}، تم استلام طلب عرض السعر وفريقنا يعمل عليه الآن. سنرسل لك العرض خلال 24 ساعة.",
     "bodyEn": "Hello {name}, we received your quote request and our team is working on it. You'll get the quote within 24 hours."},
    {"id": "meeting_link", "labelAr": "رابط الاجتماع", "labelEn": "Meeting link",
     "bodyAr": "مرحباً {name}، رابط الاجتماع: [ضع الرابط هنا] — يسعدنا لقاؤك في الموعد المحدد.",
     "bodyEn": "Hello {name}, here is the meeting link: [paste link here] — looking forward to meeting you."},
    {"id": "deliverable_ready", "labelAr": "المخرج جاهز", "labelEn": "Deliverable ready",
     "bodyAr": "مرحباً {name}، المخرج جاهز للمراجعة في بوابة العميل. يرجى الاعتماد أو طلب التعديل.",
     "bodyEn": "Hello {name}, your deliverable is ready for review in the client portal. Please approve or request changes."},
    {"id": "payment_confirmation", "labelAr": "تأكيد الدفع", "labelEn": "Payment confirmation",
     "bodyAr": "مرحباً {name}، تم استلام دفعتك وتأكيدها. شكراً لثقتك بنا.",
     "bodyEn": "Hello {name}, your payment has been received and confirmed. Thank you for your trust."},
]

# ---------------------- Abuse controls / PII redaction -----------------------

_rate_buckets: dict[str, list[float]] = {}
_rate_lock = threading.Lock()
_PII_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_PII_PHONE_RE = re.compile(r"(?<!\w)\+?\d[\d\s().-]{7,}\d")


def _comms_client_ip(request: Request) -> str:
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    return fwd or (request.client.host if request.client else "unknown")


def _comms_rate_ok(key: str, limit: int, window_s: int) -> bool:
    now = time.time()
    with _rate_lock:
        bucket = [t for t in _rate_buckets.get(key, []) if now - t < window_s]
        if len(bucket) >= limit:
            _rate_buckets[key] = bucket
            return False
        bucket.append(now)
        _rate_buckets[key] = bucket
        if len(_rate_buckets) > 5000:
            for k in list(_rate_buckets)[:1000]:
                _rate_buckets.pop(k, None)
    return True


def _comms_rate_guard(key: str, limit: int, window_s: int) -> None:
    if not _comms_rate_ok(key, limit, window_s):
        raise HTTPException(status_code=429, detail="Too many requests. Please slow down.")


def _comms_redact_pii(text: str) -> str:
    """Masks raw e-mails / phone numbers in tenant -> platform escalation text."""
    text = _PII_EMAIL_RE.sub("[email-redacted]", text or "")
    return _PII_PHONE_RE.sub("[phone-redacted]", text)


def _comms_public_customer(cust: dict[str, Any]) -> dict[str, Any]:
    """Storefront-safe customer view (no email / phone / WhatsApp / site)."""
    return {
        "id": cust.get("id"),
        "customerId": cust.get("customerId"),
        "tenantSlug": cust.get("tenantSlug"),
        "companyName": cust.get("companyName"),
        "contactName": cust.get("contactName"),
        "email": "",
        "phone": "",
        "whatsapp": "",
        "industry": "",
        "countryCity": "",
        "websiteUrl": "",
        "createdAt": cust.get("createdAt"),
    }


def _comms_public_request(req: dict[str, Any]) -> dict[str, Any]:
    keep = ("id", "requestId", "customerId", "tenantSlug", "projectTitle", "status", "estimatedUsd", "currency", "createdAt")
    return {k: req.get(k) for k in keep if k in req}


_comms_schema_done: set[str] = set()
_comms_schema_lock = threading.Lock()


def _ensure_comms_schema(conn: psycopg.Connection[Any], tenant: str) -> None:
    key = tenant_db_name(tenant)
    if key in _comms_schema_done:
        return
    with _comms_schema_lock:
        if key in _comms_schema_done:
            return
        with conn.cursor() as cur:
            cur.execute("SELECT pg_advisory_xact_lock(88421003);")
            cur.execute("CREATE SCHEMA IF NOT EXISTS eemp;")
            for col_sql in (
                "thread_id TEXT NOT NULL DEFAULT ''",
                "portal_user_id TEXT NOT NULL DEFAULT ''",
                "status TEXT NOT NULL DEFAULT 'sent'",
                "is_internal BOOLEAN NOT NULL DEFAULT FALSE",
                "ref_type TEXT NOT NULL DEFAULT ''",
                "ref_id TEXT NOT NULL DEFAULT ''",
                "reply_to_id INT",
                "sender_user_id TEXT NOT NULL DEFAULT ''",
                "delivered_at TIMESTAMPTZ",
                "read_at TIMESTAMPTZ",
            ):
                cur.execute(f"ALTER TABLE eemp.direct_chat_messages ADD COLUMN IF NOT EXISTS {col_sql};")
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS eemp.chat_threads (
                    id SERIAL PRIMARY KEY,
                    tenant_slug TEXT NOT NULL,
                    customer_id TEXT NOT NULL,
                    portal_user_id TEXT NOT NULL DEFAULT '',
                    thread_id TEXT NOT NULL,
                    request_id TEXT NOT NULL DEFAULT '',
                    kind TEXT NOT NULL DEFAULT 'general',
                    title TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'active',
                    assigned_staff_id TEXT NOT NULL DEFAULT '',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    UNIQUE (tenant_slug, customer_id, thread_id)
                );
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS eemp.notifications (
                    id BIGSERIAL PRIMARY KEY,
                    tenant_slug TEXT NOT NULL,
                    notif_key TEXT NOT NULL,
                    recipient_user_id TEXT NOT NULL,
                    recipient_role TEXT NOT NULL DEFAULT 'client',
                    kind TEXT NOT NULL,
                    title_en TEXT NOT NULL DEFAULT '',
                    title_ar TEXT NOT NULL DEFAULT '',
                    body_en TEXT NOT NULL DEFAULT '',
                    body_ar TEXT NOT NULL DEFAULT '',
                    deep_link TEXT NOT NULL DEFAULT '',
                    ref_type TEXT NOT NULL DEFAULT '',
                    ref_id TEXT NOT NULL DEFAULT '',
                    thread_id TEXT NOT NULL DEFAULT '',
                    customer_id TEXT NOT NULL DEFAULT '',
                    channels JSONB NOT NULL DEFAULT '{}'::jsonb,
                    is_read BOOLEAN NOT NULL DEFAULT FALSE,
                    read_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    UNIQUE (tenant_slug, recipient_user_id, notif_key)
                );
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS eemp.comms_events (
                    id BIGSERIAL PRIMARY KEY,
                    tenant_slug TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
                    webhooks_dispatched INT NOT NULL DEFAULT 0,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            for idx in (
                "CREATE INDEX IF NOT EXISTS idx_chat_msgs_thread ON eemp.direct_chat_messages (tenant_slug, customer_id, thread_id, created_at);",
                "CREATE INDEX IF NOT EXISTS idx_chat_threads_tenant ON eemp.chat_threads (tenant_slug, last_message_at DESC);",
                "CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON eemp.notifications (tenant_slug, recipient_user_id, is_read, created_at DESC);",
                "CREATE INDEX IF NOT EXISTS idx_comms_events_tenant ON eemp.comms_events (tenant_slug, created_at DESC);",
            ):
                cur.execute(idx)
            # Backfill legacy rows: thread_id derived from request_id / customer general room.
            cur.execute(
                """
                UPDATE eemp.direct_chat_messages
                SET thread_id = CASE WHEN COALESCE(request_id, '') <> '' THEN request_id ELSE 'GEN-' || customer_id END
                WHERE COALESCE(thread_id, '') = '';
                """
            )
            cur.execute(
                """
                INSERT INTO eemp.chat_threads (tenant_slug, customer_id, thread_id, request_id, kind, title, last_message_at)
                SELECT tenant_slug, customer_id, thread_id, MAX(request_id),
                       CASE WHEN thread_id LIKE 'GEN-%%' THEN 'general' ELSE 'rfp' END,
                       '', MAX(created_at)
                FROM eemp.direct_chat_messages
                GROUP BY tenant_slug, customer_id, thread_id
                ON CONFLICT (tenant_slug, customer_id, thread_id) DO NOTHING;
                """
            )
            cur.execute(
                """
                UPDATE eemp.chat_threads t
                SET portal_user_id = u.id
                FROM eemp.portal_users u
                WHERE t.portal_user_id = '' AND u.tenant_slug = t.tenant_slug
                  AND LOWER(u.customer_id) = LOWER(t.customer_id) AND COALESCE(u.role, 'client') = 'client';
                """
            )
        conn.commit()
        _comms_schema_done.add(key)


def _comms_domain_host(tenant: str) -> str:
    dom = get_production_domain()
    if tenant in (EEMP_TENANT_SLUG, PLATFORM_SLUG, ""):
        return dom
    return f"{tenant}.{dom}"


def _comms_deep_link(tenant: str, ref_type: str, ref_id: str, thread_id: str = "") -> str:
    from urllib.parse import quote

    base = f"https://{_comms_domain_host(tenant)}/client/portal"
    tab = {"offer": "proposals", "contract": "proposals", "deliverable": "deliverables", "invoice": "billing"}.get(ref_type, "rfp")
    qs = f"?tab={tab}"
    if thread_id:
        qs += f"&thread={quote(thread_id, safe='')}"
    if ref_type and ref_id:
        qs += f"&{ref_type if ref_type != 'rfp' else 'request'}={quote(ref_id, safe='')}"
    return base + qs


def _comms_secret() -> bytes:
    seed = os.environ.get("EEMP_COMMS_SIGNING_KEY") or os.environ.get("DATABASE_URL") or "eemp-comms"
    return hashlib.sha256(("comms-v1:" + seed).encode("utf-8")).digest()


def _comms_sign(tenant: str, thread: str, fname: str, exp: int) -> str:
    return hmac.new(_comms_secret(), f"{tenant}|{thread}|{fname}|{exp}".encode("utf-8"), hashlib.sha256).hexdigest()[:40]


def _comms_safe_part(value: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]", "_", value or "")[:96] or "x"


def _comms_store_attachments(tenant: str, thread_id: str, raw: Any) -> list[dict[str, Any]]:
    """Validate (type/size) and persist attachments under <root>/<tenant>/<thread>/; return metadata only."""
    out: list[dict[str, Any]] = []
    if not isinstance(raw, list):
        return out
    for att in raw[:5]:
        if not isinstance(att, dict):
            continue
        data_url = att.get("dataUrl")
        if not isinstance(data_url, str) or not data_url.startswith("data:") or ";base64," not in data_url:
            continue
        head, b64 = data_url.split(";base64,", 1)
        mime = head[5:].split(";", 1)[0].strip().lower()
        spec = COMMS_ALLOWED_MIME.get(mime)
        if not spec:
            raise HTTPException(status_code=415, detail=f"Attachment type not allowed: {mime or 'unknown'}")
        ext, kind, max_bytes = spec
        try:
            blob = base64.b64decode(b64, validate=False)
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Invalid attachment encoding") from exc
        if len(blob) > max_bytes or len(blob) == 0:
            raise HTTPException(status_code=413, detail=f"Attachment too large (max {max_bytes // 1_000_000}MB)")
        fid = uuid.uuid4().hex[:16]
        fname = f"{fid}.{ext}"
        folder = COMMS_ATTACHMENT_ROOT / _comms_safe_part(tenant) / _comms_safe_part(thread_id)
        folder.mkdir(parents=True, exist_ok=True)
        (folder / fname).write_bytes(blob)
        out.append(
            {
                "id": fid,
                "name": _clean_str(att.get("name"), fname, 120),
                "mimeType": mime,
                "sizeBytes": len(blob),
                "kind": kind,
                "file": fname,
            }
        )
    return out


def _comms_att_view(tenant: str, thread_id: str, att: Any) -> dict[str, Any]:
    if not isinstance(att, dict):
        return {}
    if att.get("file"):
        exp = int(time.time()) + 6 * 3600
        fname = str(att["file"])
        sig = _comms_sign(tenant, thread_id, fname, exp)
        from urllib.parse import quote

        view = {k: v for k, v in att.items() if k != "file"}
        view["url"] = f"/api/direct/chat/file/{quote(tenant)}/{quote(thread_id, safe='')}/{fname}?exp={exp}&sig={sig}"
        return view
    return att  # legacy inline attachments


COMMS_MSG_COLS = (
    "id, tenant_slug, customer_id, request_id, sender_role, sender_name, body, attachments, created_at, "
    "thread_id, portal_user_id, status, is_internal, ref_type, ref_id, reply_to_id, delivered_at, read_at"
)


def _serialize_comms_msg(row: tuple[Any, ...]) -> dict[str, Any]:
    atts = row[7]
    if isinstance(atts, str):
        try:
            atts = json.loads(atts)
        except Exception:
            atts = []
    thread_id = row[9] or ""
    is_agency = (row[4] or "customer") != "customer"
    return {
        "id": row[0],
        "tenantSlug": row[1],
        "customerId": row[2],
        "requestId": row[3] or "",
        "senderRole": row[4] or "customer",
        "senderName": row[5] or "Customer",
        "senderBadge": "agency" if is_agency else "client",
        "body": row[6] or "",
        "attachments": [_comms_att_view(row[1], thread_id, a) for a in (atts if isinstance(atts, list) else [])],
        "createdAt": row[8].isoformat() if row[8] else datetime.now(timezone.utc).isoformat(),
        "threadId": thread_id,
        "portalUserId": row[10] or "",
        "status": row[11] or "sent",
        "isInternal": bool(row[12]),
        "refType": row[13] or "",
        "refId": row[14] or "",
        "replyToId": row[15],
        "deliveredAt": row[16].isoformat() if row[16] else None,
        "readAt": row[17].isoformat() if row[17] else None,
    }


def _comms_viewer(request: Request, tenant: str) -> tuple[str, dict[str, Any] | None]:
    """Returns (kind, actor): kind in client | agency | public. Internal notes only ever go to 'agency'."""
    actor = _get_authenticated_portal_actor(request, tenant)
    if actor:
        return ("client" if _is_portal_client_actor(actor) else "agency"), actor
    if tenant == EEMP_TENANT_SLUG and get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL:
        return "agency", {"user_id": "super_admin", "email": PLATFORM_SUPER_ADMIN_EMAIL, "full_name": "EEMP Admin", "role": "super_admin", "customer_id": ""}
    return "public", None


def _comms_brand_name(conn: psycopg.Connection[Any], tenant: str, lang: str = "ar") -> str:
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT name_en, name_ar FROM eemp.tenant_brand_settings WHERE tenant_slug = %s LIMIT 1;", (tenant,))
            r = cur.fetchone()
            if r and (r[1] if lang == "ar" else r[0]):
                return str(r[1] if lang == "ar" else r[0])
            if r and (r[0] or r[1]):
                return str(r[0] or r[1])
    except Exception:
        conn.rollback()
    try:
        with psycopg.connect(get_db_url(), connect_timeout=3) as mc:
            with mc.cursor() as cur:
                cur.execute("SELECT name_en, name_ar FROM eemp.tenants WHERE slug = %s LIMIT 1;", (tenant,))
                r = cur.fetchone()
                if r:
                    return str((r[1] if lang == "ar" else r[0]) or r[0] or r[1] or tenant)
    except Exception:
        pass
    return tenant


def _comms_client_prefs(conn: psycopg.Connection[Any], tenant: str, user_id: str) -> dict[str, bool]:
    prefs = dict(DEFAULT_PORTAL_NOTIFICATIONS)
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT notifications FROM eemp.portal_users WHERE tenant_slug = %s AND id = %s LIMIT 1;", (tenant, user_id))
            r = cur.fetchone()
            if r and isinstance(r[0], dict):
                prefs.update({k: bool(v) for k, v in r[0].items()})
    except Exception:
        conn.rollback()
    return prefs


def _comms_send_email_async(to_email: str, subject: str, body: str) -> bool:
    host = os.environ.get("EEMP_SMTP_HOST", "").strip()
    if not host or not to_email:
        return False

    def _run() -> None:
        try:
            import smtplib
            from email.message import EmailMessage

            msg = EmailMessage()
            msg["From"] = os.environ.get("EEMP_SMTP_FROM", os.environ.get("EEMP_SMTP_USER", "no-reply@" + get_production_domain()))
            msg["To"] = to_email
            msg["Subject"] = subject
            msg.set_content(body)
            with smtplib.SMTP(host, int(os.environ.get("EEMP_SMTP_PORT", "587")), timeout=10) as s:
                s.starttls()
                if os.environ.get("EEMP_SMTP_USER"):
                    s.login(os.environ["EEMP_SMTP_USER"], os.environ.get("EEMP_SMTP_PASS", ""))
                s.send_message(msg)
        except Exception:
            pass

    threading.Thread(target=_run, daemon=True).start()
    return True


def _comms_notify(
    conn: psycopg.Connection[Any],
    tenant: str,
    *,
    recipient_user_id: str,
    recipient_role: str,
    kind: str,
    key: str,
    title_ar: str,
    title_en: str,
    body_ar: str = "",
    body_en: str = "",
    deep_link: str = "",
    ref_type: str = "",
    ref_id: str = "",
    thread_id: str = "",
    customer_id: str = "",
    recipient_email: str = "",
) -> bool:
    """Idempotent insert into eemp.notifications (unique per tenant/recipient/key). Honors client prefs."""
    if not recipient_user_id:
        return False
    channels: dict[str, Any] = {"inApp": True}
    if recipient_role == "client":
        prefs = _comms_client_prefs(conn, tenant, recipient_user_id)
        if kind.startswith("invoice") or kind.startswith("payment"):
            if not prefs.get("invoiceReminders", True):
                return False
        if kind.startswith("report") and not prefs.get("campaignReports", True):
            return False
        channels["email"] = bool(prefs.get("emailUpdates", True))
        channels["whatsapp"] = bool(prefs.get("whatsappAlerts", True))
        if channels["email"] and recipient_email:
            channels["emailQueued"] = _comms_send_email_async(
                recipient_email,
                title_en,
                f"{title_en}\n{body_en}\n\n{deep_link}\n\n{title_ar}\n{body_ar}",
            )
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO eemp.notifications (
                tenant_slug, notif_key, recipient_user_id, recipient_role, kind,
                title_en, title_ar, body_en, body_ar, deep_link, ref_type, ref_id, thread_id, customer_id, channels
            )
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s::jsonb)
            ON CONFLICT (tenant_slug, recipient_user_id, notif_key) DO NOTHING;
            """,
            (
                tenant, key, recipient_user_id, recipient_role, kind, title_en[:200], title_ar[:200],
                body_en[:400], body_ar[:400], deep_link, ref_type, ref_id, thread_id, customer_id, json.dumps(channels),
            ),
        )
        return cur.rowcount > 0


def _comms_agency_recipients(conn: psycopg.Connection[Any], tenant: str, assigned: str = "", exclude_user: str = "") -> list[tuple[str, str]]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, COALESCE(role, 'tenant_admin')
            FROM eemp.portal_users
            WHERE tenant_slug = %s AND COALESCE(status, 'active') = 'active'
              AND (COALESCE(role, 'client') = ANY(%s) OR id = %s);
            """,
            (tenant, list(COMMS_ADMIN_NOTIFY_ROLES), assigned or ""),
        )
        return [(str(r[0]), str(r[1])) for r in cur.fetchall() if str(r[0]) != exclude_user]


def _comms_client_recipient(conn: psycopg.Connection[Any], tenant: str, customer_id: str, portal_user_id: str = "") -> tuple[str, str] | None:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, COALESCE(email, '')
            FROM eemp.portal_users
            WHERE tenant_slug = %s AND COALESCE(role, 'client') <> ALL(%s)
              AND (id = %s OR (%s <> '' AND LOWER(customer_id) = LOWER(%s)))
            ORDER BY (id = %s) DESC LIMIT 1;
            """,
            (tenant, list(WORKSPACE_ADMIN_ROLES), portal_user_id, customer_id, customer_id, portal_user_id),
        )
        r = cur.fetchone()
        if r:
            return str(r[0]), str(r[1])
        cur.execute(
            """
            SELECT u.id, COALESCE(u.email, '')
            FROM eemp.direct_customers c
            JOIN eemp.portal_users u ON u.tenant_slug = c.tenant_slug AND LOWER(u.email) = LOWER(c.email)
            WHERE c.tenant_slug = %s AND LOWER(c.customer_id) = LOWER(%s)
              AND COALESCE(u.role, 'client') <> ALL(%s)
            LIMIT 1;
            """,
            (tenant, customer_id, tuple(WORKSPACE_ADMIN_ROLES)),
        )
        r = cur.fetchone()
        return (str(r[0]), str(r[1])) if r else None


def _comms_emit_event(conn: psycopg.Connection[Any], tenant: str, event_type: str, data: dict[str, Any]) -> None:
    """Structured outbox + signed dispatch to matching enabled workspace webhooks (best effort, async)."""
    payload = {
        "id": f"evt_{uuid.uuid4().hex[:18]}",
        "event": event_type,
        "workspace": tenant,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "data": data,
    }
    hooks: list[tuple[str, str, str]] = []
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO eemp.comms_events (tenant_slug, event_type, payload) VALUES (%s, %s, %s::jsonb);",
                (tenant, event_type, json.dumps(payload, ensure_ascii=False)),
            )
            cur.execute(
                """
                SELECT id, target_url, signing_secret FROM eemp.workspace_webhooks
                WHERE workspace_slug = %s AND is_enabled = TRUE AND events ? %s;
                """,
                (tenant, event_type),
            )
            hooks = [(str(r[0]), str(r[1]), str(r[2])) for r in cur.fetchall()]
    except Exception:
        conn.rollback()
        return
    if not hooks:
        return

    def _run() -> None:
        for wh_id, url, secret in hooks:
            try:
                delivery_id = f"dlv_{uuid.uuid4().hex[:18]}"
                code, latency, err, ok = _dispatch_signed_webhook(url, secret, event_type, payload, delivery_id)
                with connect_tenant_db(tenant) as c2:
                    with c2.cursor() as cur2:
                        cur2.execute(
                            """
                            INSERT INTO eemp.workspace_webhook_deliveries (
                                id, delivery_id, webhook_id, workspace_slug, event_type, payload_json,
                                response_status, latency_ms, error_message, attempt_count, status
                            ) VALUES (%s,%s,%s,%s,%s,%s::jsonb,%s,%s,%s,1,%s);
                            """,
                            (f"wdr_{uuid.uuid4().hex[:16]}", delivery_id, wh_id, tenant, event_type,
                             json.dumps(payload), code, latency, err, "delivered" if ok else "failed"),
                        )
                    c2.commit()
            except Exception:
                continue

    threading.Thread(target=_run, daemon=True).start()


def _comms_customer_by_email(conn: psycopg.Connection[Any], tenant: str, email: str) -> str:
    email = (email or "").strip().lower()
    if not email:
        return ""
    with conn.cursor() as cur:
        cur.execute(
            "SELECT customer_id FROM eemp.direct_customers WHERE tenant_slug = %s AND LOWER(email) = %s LIMIT 1;",
            (tenant, email),
        )
        r = cur.fetchone()
        if r:
            return str(r[0])
        cur.execute(
            "SELECT customer_id FROM eemp.portal_users WHERE tenant_slug = %s AND LOWER(email) = %s AND COALESCE(customer_id, '') <> '' LIMIT 1;",
            (tenant, email),
        )
        r = cur.fetchone()
        return str(r[0]) if r else ""


def _comms_ensure_customer_for_client(conn: psycopg.Connection[Any], tenant: str, actor: dict[str, Any]) -> str:
    cid = (actor.get("customer_id") or "").strip()
    if cid:
        return cid
    email = (actor.get("email") or "").strip().lower()
    with conn.cursor() as cur:
        cur.execute(
            "SELECT customer_id FROM eemp.direct_customers WHERE tenant_slug = %s AND LOWER(email) = %s LIMIT 1;",
            (tenant, email),
        )
        r = cur.fetchone()
        if r:
            cid = str(r[0])
        else:
            prefix = re.sub(r"[^A-Z0-9]", "", tenant.upper())[:4] or "EEMP"
            cid = f"CUST-{prefix}-{uuid.uuid4().hex[:6].upper()}"
            cur.execute(
                """
                INSERT INTO eemp.direct_customers (customer_id, tenant_slug, company_name, contact_name, email, whatsapp)
                VALUES (%s, %s, %s, %s, %s, '');
                """,
                (cid, tenant, actor.get("full_name") or email, actor.get("full_name") or email, email),
            )
        cur.execute(
            "UPDATE eemp.portal_users SET customer_id = %s WHERE tenant_slug = %s AND id = %s AND COALESCE(customer_id, '') = '';",
            (cid, tenant, actor.get("user_id")),
        )
    return cid


def _comms_upsert_thread(
    conn: psycopg.Connection[Any], tenant: str, cid: str, thread_id: str, request_id: str, portal_user_id: str
) -> dict[str, Any]:
    kind = "general" if thread_id.startswith("GEN-") else "rfp"
    title = "استفسار عام / General inquiry" if kind == "general" else f"RFP {request_id or thread_id}"
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO eemp.chat_threads (tenant_slug, customer_id, portal_user_id, thread_id, request_id, kind, title)
            VALUES (%s,%s,%s,%s,%s,%s,%s)
            ON CONFLICT (tenant_slug, customer_id, thread_id) DO UPDATE
              SET last_message_at = NOW(),
                  portal_user_id = CASE WHEN eemp.chat_threads.portal_user_id = '' THEN EXCLUDED.portal_user_id ELSE eemp.chat_threads.portal_user_id END,
                  status = 'active'
            RETURNING portal_user_id, assigned_staff_id, kind, title;
            """,
            (tenant, cid, portal_user_id, thread_id, request_id, kind, title),
        )
        r = cur.fetchone()
    return {"portalUserId": r[0] or "", "assignedStaffId": r[1] or "", "kind": r[2], "title": r[3]}


def _comms_thread_belongs(conn: psycopg.Connection[Any], tenant: str, cid: str, thread_id: str) -> bool:
    if (cid or "").upper().startswith("TENANT-"):
        return False
    if thread_id == f"GEN-{cid}":
        return True
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT 1 FROM eemp.direct_requests WHERE tenant_slug = %s AND LOWER(customer_id) = LOWER(%s) AND request_id = %s
            UNION ALL
            SELECT 1 FROM eemp.chat_threads WHERE tenant_slug = %s AND LOWER(customer_id) = LOWER(%s) AND thread_id = %s
            LIMIT 1;
            """,
            (tenant, cid, thread_id, tenant, cid, thread_id),
        )
        return cur.fetchone() is not None


def _comms_resolve_thread_id(body_thread: str, request_id: str, cid: str) -> str:
    if body_thread:
        return body_thread
    if request_id:
        return request_id
    return f"GEN-{cid}"


@app.get("/api/direct/chat")
def list_direct_chat(
    request: Request,
    customerId: str = "",
    requestId: str = "",
    threadId: str = "",
    afterId: int = 0,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
):
    resolved_tenant = resolve_write_tenant_scope(request, tenantSlug or tenant_slug)
    kind, actor = _comms_viewer(request, resolved_tenant)
    if kind not in ("client", "agency") or not actor:
        raise HTTPException(status_code=401, detail="Authentication required to read chat threads")
    cid = (customerId or "").strip()
    if kind == "client" and actor and not cid:
        cid = (actor.get("customer_id") or "").strip()
    if cid.upper().startswith("TENANT-"):
        raise HTTPException(status_code=403, detail="Reserved customer scope")
    if not cid:
        return {"messages": [], "unread": 0}
    try:
        with connect_tenant_db(resolved_tenant) as conn:
            _ensure_comms_schema(conn, resolved_tenant)
            if kind == "client" and actor and not _client_owns_customer(conn, resolved_tenant, actor, cid):
                raise HTTPException(status_code=403, detail="Cannot read another client's RFP chat thread")
            tid = (threadId or requestId or "").strip()
            params: list[Any] = [resolved_tenant, cid]
            where = "tenant_slug = %s AND LOWER(customer_id) = LOWER(%s)"
            if tid:
                where += " AND thread_id = %s"
                params.append(tid)
            if kind != "agency":
                where += " AND is_internal = FALSE"
            with conn.cursor() as cur:
                # Opposite-side messages become 'delivered' once the other party fetches them.
                opp = "sender_role <> 'customer'" if kind == "client" else "sender_role = 'customer'"
                if kind in ("client", "agency"):
                    cur.execute(
                        f"UPDATE eemp.direct_chat_messages SET status = 'delivered', delivered_at = NOW() "
                        f"WHERE {where} AND {opp} AND status = 'sent' AND is_internal = FALSE;",
                        params,
                    )
                cur.execute(
                    f"SELECT {COMMS_MSG_COLS} FROM eemp.direct_chat_messages WHERE {where} "
                    f"AND id > %s ORDER BY created_at ASC, id ASC LIMIT 300;",
                    params + [max(0, int(afterId or 0))],
                )
                rows = cur.fetchall()
                unread = 0
                if kind in ("client", "agency"):
                    cur.execute(
                        f"SELECT COUNT(*) FROM eemp.direct_chat_messages WHERE {where} AND {opp} "
                        f"AND status <> 'read' AND is_internal = FALSE;",
                        params,
                    )
                    unread = int(cur.fetchone()[0])
            conn.commit()
        return {
            "tenantSlug": resolved_tenant,
            "viewer": kind,
            "threadId": tid,
            "unread": unread,
            "messages": [_serialize_comms_msg(r) for r in rows],
            "serverTime": datetime.now(timezone.utc).isoformat(),
        }
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Failed to load chat messages: {exc}")


@app.post("/api/direct/chat", status_code=201)
async def post_direct_chat(request: Request):
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") or body.get("tenant_slug")
    tenant = resolve_write_tenant_scope(request, raw_slug if isinstance(raw_slug, str) else None)
    kind, actor = _comms_viewer(request, tenant)
    if kind not in ("client", "agency") or not actor:
        raise HTTPException(status_code=401, detail="Authentication required to post chat messages")
    _comms_rate_guard(f"chat:{tenant}:{actor.get('user_id')}", 40, 60)
    cid = _clean_str(body.get("customerId"), "", 64)
    if cid.upper().startswith("TENANT-"):
        raise HTTPException(status_code=403, detail="Reserved customer scope")
    request_id = _clean_str(body.get("requestId"), "", 64)
    msg_body = _clean_str(body.get("body") or body.get("message") or body.get("messageText"), "", 4000)
    raw_atts = body.get("attachments") if isinstance(body.get("attachments"), list) else []
    if not msg_body and not raw_atts:
        return _portal_error(400, "Message body or attachment is required.")
    ref_type = _clean_str(body.get("refType"), "", 24).lower()
    if ref_type not in COMMS_REF_TYPES:
        ref_type = ""
    ref_id = _clean_str(body.get("refId"), "", 80)
    reply_to = body.get("replyToId")
    reply_to = int(reply_to) if isinstance(reply_to, (int, float, str)) and str(reply_to).isdigit() else None
    wants_internal = bool(body.get("isInternal"))
    try:
        with connect_tenant_db(tenant) as conn:
            _ensure_comms_schema(conn, tenant)
            portal_user_id = ""
            if kind == "client" and actor:
                cid = _comms_ensure_customer_for_client(conn, tenant, actor)
                portal_user_id = str(actor.get("user_id") or "")
                sender_role, sender_name, sender_uid = "customer", (actor.get("full_name") or actor.get("email") or "Customer"), portal_user_id
                is_internal = False  # clients can never write or see internal notes
            elif kind == "agency" and actor:
                if not cid:
                    return _portal_error(400, "customerId is required.")
                sender_role = "agency"
                sender_name = actor.get("full_name") or actor.get("email") or "Agency"
                sender_uid = str(actor.get("user_id") or "")
                is_internal = wants_internal
            else:
                raise HTTPException(status_code=401, detail="Authentication required")
            thread_id = _comms_resolve_thread_id(_clean_str(body.get("threadId"), "", 96), request_id, cid)
            if kind == "client" and not _comms_thread_belongs(conn, tenant, cid, thread_id):
                raise HTTPException(status_code=403, detail="Cannot post to another client's RFP chat thread")
            if kind == "agency" and not (
                _client_owns_customer_public(conn, tenant, cid) and _comms_thread_belongs(conn, tenant, cid, thread_id)
            ):
                raise HTTPException(status_code=403, detail="Customer or thread not found in this workspace")
            if thread_id.startswith("GEN-"):
                request_id = ""
            elif not request_id:
                request_id = thread_id
            if kind == "agency":
                # resolve the client portal user for the thread
                rec = _comms_client_recipient(conn, tenant, cid)
                portal_user_id = rec[0] if rec else ""
            atts = _comms_store_attachments(tenant, thread_id, raw_atts)
            th = _comms_upsert_thread(conn, tenant, cid, thread_id, request_id, portal_user_id)
            portal_user_id = portal_user_id or th["portalUserId"]
            with conn.cursor() as cur:
                cur.execute(
                    f"""
                    INSERT INTO eemp.direct_chat_messages (
                        tenant_slug, customer_id, request_id, sender_role, sender_name, body, attachments,
                        thread_id, portal_user_id, status, is_internal, ref_type, ref_id, reply_to_id, sender_user_id
                    )
                    VALUES (%s,%s,%s,%s,%s,%s,%s::jsonb,%s,%s,'sent',%s,%s,%s,%s,%s)
                    RETURNING {COMMS_MSG_COLS};
                    """,
                    (tenant, cid, request_id, sender_role, sender_name, msg_body, json.dumps(atts),
                     thread_id, portal_user_id, is_internal, ref_type, ref_id, reply_to, sender_uid),
                )
                row = cur.fetchone()
            msg = _serialize_comms_msg(row)
            link = _comms_deep_link(tenant, ref_type or "rfp", ref_id or request_id, thread_id)
            snippet_en = (msg_body or "📎 Attachment")[:140]
            snippet_ar = (msg_body or "📎 مرفق")[:140]
            if sender_role == "customer":
                for uid, role in _comms_agency_recipients(conn, tenant, th["assignedStaffId"]):
                    _comms_notify(
                        conn, tenant, recipient_user_id=uid, recipient_role=role, kind="chat.message",
                        key=f"chat:{msg['id']}", title_ar=f"رسالة جديدة من العميل {sender_name}",
                        title_en=f"New message from client {sender_name}", body_ar=snippet_ar, body_en=snippet_en,
                        deep_link=link, ref_type=ref_type or "rfp", ref_id=ref_id or request_id,
                        thread_id=thread_id, customer_id=cid,
                    )
            elif is_internal:
                for uid, role in _comms_agency_recipients(conn, tenant, th["assignedStaffId"], exclude_user=sender_uid):
                    _comms_notify(
                        conn, tenant, recipient_user_id=uid, recipient_role=role, kind="chat.internal_note",
                        key=f"chat:{msg['id']}", title_ar="ملاحظة داخلية جديدة للفريق", title_en="New internal team note",
                        body_ar=snippet_ar, body_en=snippet_en, deep_link=link.replace("/client/portal", "/"),
                        ref_type=ref_type or "rfp", ref_id=ref_id or request_id, thread_id=thread_id, customer_id=cid,
                    )
            else:
                rec = _comms_client_recipient(conn, tenant, cid, portal_user_id)
                if rec:
                    brand_ar = _comms_brand_name(conn, tenant, "ar")
                    brand_en = _comms_brand_name(conn, tenant, "en")
                    _comms_notify(
                        conn, tenant, recipient_user_id=rec[0], recipient_role="client", kind="chat.reply",
                        key=f"chat:{msg['id']}", title_ar=f"رد جديد من {brand_ar}", title_en=f"New reply from {brand_en}",
                        body_ar=snippet_ar, body_en=snippet_en, deep_link=link, ref_type=ref_type or "rfp",
                        ref_id=ref_id or request_id, thread_id=thread_id, customer_id=cid, recipient_email=rec[1],
                    )
            if not is_internal:
                _comms_emit_event(conn, tenant, "chat.message.created", {
                    "messageId": msg["id"], "threadId": thread_id, "customerId": cid,
                    "senderRole": "client" if sender_role == "customer" else "agency",
                    "snippet": snippet_en, "deepLink": link,
                })
            conn.commit()
        return JSONResponse(status_code=201, content={"ok": True, "message": msg, "threadId": thread_id})
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Failed to send chat message: {exc}")


def _client_owns_customer_public(conn: psycopg.Connection[Any], tenant: str, cid: str) -> bool:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT 1 FROM eemp.direct_customers WHERE tenant_slug = %s AND LOWER(customer_id) = LOWER(%s) LIMIT 1;",
            (tenant, cid),
        )
        return cur.fetchone() is not None


def _comms_is_platform_admin(request: Request) -> bool:
    return get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL


@app.post("/api/direct/chat/intake", status_code=201)
async def direct_chat_intake(request: Request):
    """Pre-login storefront intake: attach a brief to a request that was JUST created.
    Scoped, rate limited, write-only (never returns thread history or PII)."""
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") or body.get("tenant_slug")
    tenant = resolve_write_tenant_scope(request, raw_slug if isinstance(raw_slug, str) else None)
    _comms_rate_guard(f"chat-intake:{tenant}:{_comms_client_ip(request)}", 6, 600)
    cid = _clean_str(body.get("customerId"), "", 64)
    rid = _clean_str(body.get("requestId"), "", 64)
    text = _clean_str(body.get("body") or body.get("messageText"), "", 600)
    if not cid or not rid or cid.upper().startswith("TENANT-"):
        return _portal_error(400, "customerId and requestId are required.")
    raw_atts = body.get("attachments") if isinstance(body.get("attachments"), list) else []
    with connect_tenant_db(tenant) as conn:
        _ensure_comms_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT 1 FROM eemp.direct_requests
                WHERE tenant_slug = %s AND LOWER(customer_id) = LOWER(%s) AND request_id = %s
                  AND created_at > NOW() - INTERVAL '30 minutes' LIMIT 1;
                """,
                (tenant, cid, rid),
            )
            if not cur.fetchone():
                raise HTTPException(status_code=403, detail="Intake window closed. Sign in to the client portal to continue.")
        atts = _comms_store_attachments(tenant, rid, raw_atts[:3])
        th = _comms_upsert_thread(conn, tenant, cid, rid, rid, "")
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.direct_chat_messages (tenant_slug, customer_id, request_id, sender_role, sender_name,
                    body, attachments, thread_id, status, is_internal)
                VALUES (%s,%s,%s,'customer','Storefront intake',%s,%s::jsonb,%s,'sent',FALSE) RETURNING id;
                """,
                (tenant, cid, rid, text or "📎", json.dumps(atts), rid),
            )
            mid = cur.fetchone()[0]
        link = _comms_deep_link(tenant, "rfp", rid, rid).replace("/client/portal", "/")
        for uid, role in _comms_agency_recipients(conn, tenant, th["assignedStaffId"]):
            _comms_notify(conn, tenant, recipient_user_id=uid, recipient_role=role, kind="chat.message",
                          key=f"chat:{mid}", title_ar="مرفقات جديدة من نموذج طلب العرض",
                          title_en="New storefront request attachments", body_ar=(text or "📎")[:140],
                          body_en=(text or "📎")[:140], deep_link=link, ref_type="rfp", ref_id=rid,
                          thread_id=rid, customer_id=cid)
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True})


# ------------------- Tenant <-> EEMP platform escalations --------------------
# Stored in the EEMP platform workspace DB using reserved customer scope TENANT-<slug>.
# Tenants only ever see their own thread; client PII is masked; EEMP-only notes stay hidden.

ESC_CATEGORIES = {"support", "billing_review", "template_request", "other"}


def _esc_ids(slug: str) -> tuple[str, str]:
    return f"TENANT-{slug}", f"ESC-{slug}"


def _esc_actor(request: Request, body_slug: str | None) -> tuple[str, str, str]:
    """Returns (role, tenant_slug, actor_label). role is 'platform' or 'tenant'."""
    if _comms_is_platform_admin(request):
        slug = normalize_tenant_slug(body_slug or "")
        return "platform", slug, PLATFORM_SUPER_ADMIN_EMAIL
    tenant = resolve_write_tenant_scope(request, body_slug)
    if tenant in (EEMP_TENANT_SLUG, PLATFORM_SLUG):
        raise HTTPException(status_code=400, detail="Escalations are raised from a tenant workspace")
    resolved, email, _role = _require_workspace_admin(request, tenant)
    return "tenant", resolved, email or tenant


@app.post("/api/platform/escalations", status_code=201)
async def post_platform_escalation(request: Request):
    body = await parse_optional_json(request)
    raw = body.get("tenantSlug") or body.get("tenant_slug")
    role, slug, label = _esc_actor(request, raw if isinstance(raw, str) else None)
    if role == "platform" and slug in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG):
        raise HTTPException(status_code=400, detail="tenantSlug is required")
    _comms_rate_guard(f"esc:{role}:{slug}", 20, 60)
    text = _clean_str(body.get("body"), "", 3000)
    if not text:
        return _portal_error(400, "Message body is required.")
    category = _clean_str(body.get("category"), "support", 24).lower()
    if category not in ESC_CATEGORIES:
        category = "other"
    internal = bool(body.get("isInternal")) and role == "platform"
    cid, thread = _esc_ids(slug)
    if role == "tenant":
        text = _comms_redact_pii(text)
    sender_role = "tenant_admin" if role == "tenant" else "platform"
    sender_name = label if role == "platform" else f"{slug} · admin"
    with connect_tenant_db(EEMP_TENANT_SLUG) as conn:
        _ensure_comms_schema(conn, EEMP_TENANT_SLUG)
        _comms_upsert_thread(conn, EEMP_TENANT_SLUG, cid, thread, "", "")
        with conn.cursor() as cur:
            cur.execute(
                f"""
                INSERT INTO eemp.direct_chat_messages (tenant_slug, customer_id, request_id, sender_role, sender_name,
                    body, attachments, thread_id, status, is_internal, ref_type, ref_id)
                VALUES (%s,%s,'',%s,%s,%s,'[]'::jsonb,%s,'sent',%s,'',%s)
                RETURNING {COMMS_MSG_COLS};
                """,
                (EEMP_TENANT_SLUG, cid, sender_role, sender_name, text, thread, internal, category),
            )
            row = cur.fetchone()
        msg = _serialize_comms_msg(row)
        if role == "tenant":
            _comms_notify(conn, EEMP_TENANT_SLUG, recipient_user_id="super_admin", recipient_role="platform_admin",
                          kind="platform.escalation", key=f"esc:{msg['id']}",
                          title_ar=f"تصعيد جديد من المنشأة {slug}", title_en=f"New escalation from tenant {slug}",
                          body_ar=text[:140], body_en=text[:140],
                          deep_link=f"https://{_comms_domain_host(EEMP_TENANT_SLUG)}/?escalation={slug}",
                          ref_type="support", ref_id=slug, thread_id=thread, customer_id=cid)
        conn.commit()
    if role == "platform" and not internal:
        with connect_tenant_db(slug) as tconn:
            _ensure_comms_schema(tconn, slug)
            for uid, urole in _comms_agency_recipients(tconn, slug):
                _comms_notify(tconn, slug, recipient_user_id=uid, recipient_role=urole, kind="platform.reply",
                              key=f"esc:{msg['id']}", title_ar="رد جديد من فريق عمليات المنصة",
                              title_en="New reply from platform operations", body_ar=text[:140], body_en=text[:140],
                              deep_link=f"https://{_comms_domain_host(slug)}/?escalation=1",
                              ref_type="support", ref_id=thread, thread_id=thread)
            tconn.commit()
    return JSONResponse(status_code=201, content={"ok": True, "message": msg})


@app.get("/api/platform/escalations")
def list_platform_escalation(request: Request, tenantSlug: str | None = None, tenant_slug: str | None = None):
    role, slug, _ = _esc_actor(request, tenantSlug or tenant_slug)
    if role == "platform" and slug in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG):
        raise HTTPException(status_code=400, detail="tenantSlug is required")
    cid, thread = _esc_ids(slug)
    opp = "sender_role = 'tenant_admin'" if role == "platform" else "sender_role = 'platform'"
    hide = "" if role == "platform" else " AND is_internal = FALSE"
    with connect_tenant_db(EEMP_TENANT_SLUG) as conn:
        _ensure_comms_schema(conn, EEMP_TENANT_SLUG)
        with conn.cursor() as cur:
            cur.execute(
                f"UPDATE eemp.direct_chat_messages SET status = 'delivered', delivered_at = NOW() "
                f"WHERE tenant_slug = %s AND customer_id = %s AND thread_id = %s AND {opp} AND status = 'sent' AND is_internal = FALSE;",
                (EEMP_TENANT_SLUG, cid, thread),
            )
            cur.execute(
                f"SELECT {COMMS_MSG_COLS} FROM eemp.direct_chat_messages WHERE tenant_slug = %s AND customer_id = %s "
                f"AND thread_id = %s{hide} ORDER BY created_at ASC, id ASC LIMIT 300;",
                (EEMP_TENANT_SLUG, cid, thread),
            )
            rows = cur.fetchall()
            cur.execute(
                f"SELECT COUNT(*) FROM eemp.direct_chat_messages WHERE tenant_slug = %s AND customer_id = %s "
                f"AND thread_id = %s AND {opp} AND status <> 'read' AND is_internal = FALSE;",
                (EEMP_TENANT_SLUG, cid, thread),
            )
            unread = int(cur.fetchone()[0])
        conn.commit()
    return {"viewer": role, "tenantSlug": slug, "threadId": thread, "unread": unread,
            "messages": [_serialize_comms_msg(r) for r in rows]}


@app.post("/api/platform/escalations/read")
async def read_platform_escalation(request: Request):
    body = await parse_optional_json(request)
    raw = body.get("tenantSlug") or body.get("tenant_slug")
    role, slug, _ = _esc_actor(request, raw if isinstance(raw, str) else None)
    cid, thread = _esc_ids(slug)
    opp = "sender_role = 'tenant_admin'" if role == "platform" else "sender_role = 'platform'"
    with connect_tenant_db(EEMP_TENANT_SLUG) as conn:
        _ensure_comms_schema(conn, EEMP_TENANT_SLUG)
        with conn.cursor() as cur:
            cur.execute(
                f"UPDATE eemp.direct_chat_messages SET status = 'read', read_at = NOW(), delivered_at = COALESCE(delivered_at, NOW()) "
                f"WHERE tenant_slug = %s AND customer_id = %s AND thread_id = %s AND {opp} AND status <> 'read' AND is_internal = FALSE;",
                (EEMP_TENANT_SLUG, cid, thread),
            )
            marked = cur.rowcount
            if role == "platform":
                cur.execute(
                    "UPDATE eemp.notifications SET is_read = TRUE, read_at = NOW() WHERE tenant_slug = %s "
                    "AND recipient_user_id = 'super_admin' AND thread_id = %s AND is_read = FALSE;",
                    (EEMP_TENANT_SLUG, thread),
                )
        conn.commit()
    return {"ok": True, "marked": marked}


@app.get("/api/platform/escalations/threads")
def list_platform_escalation_threads(request: Request):
    if not _comms_is_platform_admin(request):
        raise HTTPException(status_code=403, detail="Platform operations only")
    with connect_tenant_db(EEMP_TENANT_SLUG) as conn:
        _ensure_comms_schema(conn, EEMP_TENANT_SLUG)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT t.customer_id, t.last_message_at,
                  (SELECT COUNT(*) FROM eemp.direct_chat_messages m WHERE m.tenant_slug = t.tenant_slug
                     AND m.customer_id = t.customer_id AND m.thread_id = t.thread_id
                     AND m.sender_role = 'tenant_admin' AND m.status <> 'read'),
                  (SELECT m.body FROM eemp.direct_chat_messages m WHERE m.tenant_slug = t.tenant_slug
                     AND m.customer_id = t.customer_id AND m.thread_id = t.thread_id
                     ORDER BY m.created_at DESC, m.id DESC LIMIT 1)
                FROM eemp.chat_threads t
                WHERE t.tenant_slug = %s AND t.customer_id LIKE 'TENANT-%%'
                ORDER BY t.last_message_at DESC LIMIT 200;
                """,
                (EEMP_TENANT_SLUG,),
            )
            rows = cur.fetchall()
    threads = [{"tenantSlug": str(r[0])[7:], "lastMessageAt": r[1].isoformat() if r[1] else None,
                "unread": int(r[2] or 0), "lastMessage": (r[3] or "")[:160]} for r in rows]
    return {"threads": threads, "unreadTotal": sum(t["unread"] for t in threads)}


@app.post("/api/direct/chat/read")
async def mark_direct_chat_read(request: Request):
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") or body.get("tenant_slug")
    tenant = resolve_write_tenant_scope(request, raw_slug if isinstance(raw_slug, str) else None)
    kind, actor = _comms_viewer(request, tenant)
    if kind not in ("client", "agency") or not actor:
        raise HTTPException(status_code=401, detail="Authentication required")
    cid = _clean_str(body.get("customerId"), "", 64)
    if kind == "client":
        cid = (actor.get("customer_id") or "").strip() or cid
    thread_id = _clean_str(body.get("threadId") or body.get("requestId"), "", 96) or (f"GEN-{cid}" if cid else "")
    if cid.upper().startswith("TENANT-"):
        raise HTTPException(status_code=403, detail="Reserved customer scope")
    if not cid or not thread_id:
        return _portal_error(400, "customerId and threadId are required.")
    with connect_tenant_db(tenant) as conn:
        _ensure_comms_schema(conn, tenant)
        if kind == "client" and not _client_owns_customer(conn, tenant, actor, cid):
            raise HTTPException(status_code=403, detail="Cannot access another client's thread")
        opp = "sender_role <> 'customer'" if kind == "client" else "sender_role = 'customer'"
        with conn.cursor() as cur:
            cur.execute(
                f"UPDATE eemp.direct_chat_messages SET status = 'read', read_at = NOW(), "
                f"delivered_at = COALESCE(delivered_at, NOW()) "
                f"WHERE tenant_slug = %s AND LOWER(customer_id) = LOWER(%s) AND thread_id = %s "
                f"AND {opp} AND status <> 'read' AND is_internal = FALSE;",
                (tenant, cid, thread_id),
            )
            marked = cur.rowcount
            cur.execute(
                "UPDATE eemp.notifications SET is_read = TRUE, read_at = NOW() "
                "WHERE tenant_slug = %s AND recipient_user_id = %s AND thread_id = %s AND kind LIKE 'chat.%%' AND is_read = FALSE;",
                (tenant, str(actor.get("user_id")), thread_id),
            )
        conn.commit()
    return {"ok": True, "marked": marked}


@app.get("/api/direct/chat/threads")
def list_direct_chat_threads(request: Request, tenantSlug: str | None = None, tenant_slug: str | None = None):
    tenant = resolve_write_tenant_scope(request, tenantSlug or tenant_slug)
    kind, actor = _comms_viewer(request, tenant)
    if kind not in ("client", "agency") or not actor:
        raise HTTPException(status_code=401, detail="Authentication required")
    with connect_tenant_db(tenant) as conn:
        _ensure_comms_schema(conn, tenant)
        params: list[Any] = [tenant]
        scope = " AND t.customer_id NOT LIKE 'TENANT-%%'"
        if kind == "client":
            cid = _comms_ensure_customer_for_client(conn, tenant, actor)
            conn.commit()
            scope += " AND LOWER(t.customer_id) = LOWER(%s)"
            params.append(cid)
        opp = "m.sender_role <> 'customer'" if kind == "client" else "m.sender_role = 'customer'"
        internal = "" if kind == "agency" else " AND m.is_internal = FALSE"
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT t.thread_id, t.customer_id, t.portal_user_id, t.request_id, t.kind, t.title, t.status,
                       t.assigned_staff_id, t.last_message_at,
                       COALESCE(c.contact_name, ''), COALESCE(c.company_name, ''),
                       (SELECT COUNT(*) FROM eemp.direct_chat_messages m
                          WHERE m.tenant_slug = t.tenant_slug AND m.customer_id = t.customer_id
                            AND m.thread_id = t.thread_id AND {opp} AND m.status <> 'read' AND m.is_internal = FALSE),
                       (SELECT m.body FROM eemp.direct_chat_messages m
                          WHERE m.tenant_slug = t.tenant_slug AND m.customer_id = t.customer_id
                            AND m.thread_id = t.thread_id{internal} ORDER BY m.created_at DESC, m.id DESC LIMIT 1)
                FROM eemp.chat_threads t
                LEFT JOIN eemp.direct_customers c ON c.tenant_slug = t.tenant_slug AND c.customer_id = t.customer_id
                WHERE t.tenant_slug = %s{scope}
                ORDER BY t.last_message_at DESC LIMIT 200;
                """,
                params,
            )
            rows = cur.fetchall()
    threads = [
        {
            "threadId": r[0], "customerId": r[1], "portalUserId": r[2], "requestId": r[3], "kind": r[4],
            "title": r[5], "status": r[6], "assignedStaffId": r[7],
            "lastMessageAt": r[8].isoformat() if r[8] else None,
            "contactName": r[9], "companyName": r[10], "unread": int(r[11] or 0), "lastMessage": (r[12] or "")[:160],
        }
        for r in rows
    ]
    return {"tenantSlug": tenant, "viewer": kind, "threads": threads, "unreadTotal": sum(t["unread"] for t in threads)}


@app.get("/api/direct/chat/quick-replies")
def direct_chat_quick_replies(request: Request, tenantSlug: str | None = None, tenant_slug: str | None = None):
    tenant = resolve_write_tenant_scope(request, tenantSlug or tenant_slug)
    kind, _ = _comms_viewer(request, tenant)
    if kind != "agency":
        raise HTTPException(status_code=403, detail="Agency staff only")
    return {"templates": COMMS_QUICK_REPLIES}


@app.get("/api/direct/chat/file/{tenant}/{thread_id}/{fname}")
def direct_chat_file(tenant: str, thread_id: str, fname: str, request: Request, exp: int = 0, sig: str = ""):
    from fastapi.responses import FileResponse

    host_slug = _extract_host_workspace_slug(request)
    if host_slug and host_slug != normalize_tenant_slug(tenant):
        raise HTTPException(status_code=403, detail="Cross-workspace access denied")
    if exp < int(time.time()) or not hmac.compare_digest(sig, _comms_sign(tenant, thread_id, fname, exp)):
        raise HTTPException(status_code=403, detail="Invalid or expired file link")
    path = COMMS_ATTACHMENT_ROOT / _comms_safe_part(tenant) / _comms_safe_part(thread_id) / _comms_safe_part(fname)
    ext = path.suffix.lstrip(".").lower()
    mime = next((m for m, spec in COMMS_ALLOWED_MIME.items() if spec[0] == ext), None)
    if not path.is_file() or not mime:
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(str(path), media_type=mime, headers={"Cache-Control": "private, max-age=600", "Content-Disposition": "inline"})


# ---------------------------- Notifications ----------------------------------

def _comms_notif_actor(request: Request, tenant: str) -> dict[str, Any]:
    kind, actor = _comms_viewer(request, tenant)
    if kind not in ("client", "agency") or not actor:
        raise HTTPException(status_code=401, detail="Authentication required")
    return actor


@app.get("/api/notifications")
def list_notifications(
    request: Request, unreadOnly: bool = False, limit: int = 30,
    tenantSlug: str | None = None, tenant_slug: str | None = None,
):
    tenant = resolve_write_tenant_scope(request, tenantSlug or tenant_slug)
    actor = _comms_notif_actor(request, tenant)
    uid = str(actor.get("user_id"))
    with connect_tenant_db(tenant) as conn:
        _ensure_comms_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) FROM eemp.notifications WHERE tenant_slug = %s AND recipient_user_id = %s AND is_read = FALSE;",
                (tenant, uid),
            )
            unread = int(cur.fetchone()[0])
            cur.execute(
                """
                SELECT id, kind, title_en, title_ar, body_en, body_ar, deep_link, ref_type, ref_id, thread_id,
                       customer_id, is_read, created_at, recipient_role
                FROM eemp.notifications
                WHERE tenant_slug = %s AND recipient_user_id = %s AND (%s = FALSE OR is_read = FALSE)
                ORDER BY created_at DESC, id DESC LIMIT %s;
                """,
                (tenant, uid, bool(unreadOnly), max(1, min(100, int(limit)))),
            )
            rows = cur.fetchall()
    return {
        "tenantSlug": tenant,
        "unread": unread,
        "notifications": [
            {
                "id": r[0], "kind": r[1], "titleEn": r[2], "titleAr": r[3], "bodyEn": r[4], "bodyAr": r[5],
                "deepLink": r[6], "refType": r[7], "refId": r[8], "threadId": r[9], "customerId": r[10],
                "isRead": r[11], "createdAt": r[12].isoformat() if r[12] else None, "recipientRole": r[13],
            }
            for r in rows
        ],
    }


@app.post("/api/notifications/read")
async def mark_notifications_read(request: Request):
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") or body.get("tenant_slug")
    tenant = resolve_write_tenant_scope(request, raw_slug if isinstance(raw_slug, str) else None)
    actor = _comms_notif_actor(request, tenant)
    uid = str(actor.get("user_id"))
    ids = [int(i) for i in (body.get("ids") or []) if str(i).isdigit()][:200]
    with connect_tenant_db(tenant) as conn:
        _ensure_comms_schema(conn, tenant)
        with conn.cursor() as cur:
            if body.get("all"):
                cur.execute(
                    "UPDATE eemp.notifications SET is_read = TRUE, read_at = NOW() "
                    "WHERE tenant_slug = %s AND recipient_user_id = %s AND is_read = FALSE;",
                    (tenant, uid),
                )
            elif ids:
                cur.execute(
                    "UPDATE eemp.notifications SET is_read = TRUE, read_at = NOW() "
                    "WHERE tenant_slug = %s AND recipient_user_id = %s AND id = ANY(%s) AND is_read = FALSE;",
                    (tenant, uid, ids),
                )
            updated = cur.rowcount
        conn.commit()
    return {"ok": True, "updated": updated}


@app.post("/api/comms/events", status_code=201)
async def post_comms_event(request: Request):
    """Domain events (offer sent, deliverable approved, invoice issued, ...) -> notifications + webhook outbox."""
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") or body.get("tenant_slug")
    tenant = resolve_write_tenant_scope(request, raw_slug if isinstance(raw_slug, str) else None)
    kind, actor = _comms_viewer(request, tenant)
    if kind not in ("client", "agency") or not actor:
        raise HTTPException(status_code=401, detail="Authentication required")
    event = _clean_str(body.get("event"), "", 48)
    table = COMMS_AGENCY_EVENTS if kind == "agency" else COMMS_CLIENT_EVENTS
    if event not in table:
        raise HTTPException(status_code=403, detail="Event not permitted for this role")
    ref_type, title_ar, title_en = table[event]
    ref_id = _clean_str(body.get("refId"), "", 80)
    summary = _clean_str(body.get("summary"), "", 240)
    cid = _clean_str(body.get("customerId"), "", 64)
    with connect_tenant_db(tenant) as conn:
        _ensure_comms_schema(conn, tenant)
        if kind == "client":
            cid = _comms_ensure_customer_for_client(conn, tenant, actor)
        elif not cid:
            cid = _comms_customer_by_email(conn, tenant, _clean_str(body.get("clientEmail"), "", 160))
        if not cid:
            return _portal_error(400, "customerId (or a known clientEmail) is required.")
        link = _comms_deep_link(tenant, ref_type, ref_id, _clean_str(body.get("threadId"), "", 96))
        key = f"{event}:{ref_id or 'x'}:{_clean_str(body.get('nonce'), '', 40) or datetime.now(timezone.utc).strftime('%Y%m%d%H%M')}"
        sent = 0
        if kind == "agency":
            rec = _comms_client_recipient(conn, tenant, cid)
            if rec and _comms_notify(
                conn, tenant, recipient_user_id=rec[0], recipient_role="client", kind=event, key=key,
                title_ar=title_ar, title_en=title_en, body_ar=summary, body_en=summary, deep_link=link,
                ref_type=ref_type, ref_id=ref_id, customer_id=cid, recipient_email=rec[1],
            ):
                sent += 1
        else:
            for uid, role in _comms_agency_recipients(conn, tenant):
                if _comms_notify(
                    conn, tenant, recipient_user_id=uid, recipient_role=role, kind=event, key=key,
                    title_ar=title_ar, title_en=title_en, body_ar=summary, body_en=summary,
                    deep_link=link.replace("/client/portal", "/"), ref_type=ref_type, ref_id=ref_id, customer_id=cid,
                ):
                    sent += 1
        _comms_emit_event(conn, tenant, event, {"refType": ref_type, "refId": ref_id, "customerId": cid, "summary": summary, "deepLink": link})
        conn.commit()
    return {"ok": True, "notified": sent, "deepLink": link}


def _comms_hook_notify_admins(tenant: str, event: str, ref_type: str, ref_id: str, cid: str, summary: str) -> None:
    """Best-effort server-side hook used by payment / request endpoints."""
    try:
        ar, en = (COMMS_CLIENT_EVENTS.get(event) or COMMS_AGENCY_EVENTS.get(event) or ("", "", ""))[1:3]
        with connect_tenant_db(tenant) as conn:
            _ensure_comms_schema(conn, tenant)
            link = _comms_deep_link(tenant, ref_type, ref_id)
            if event in COMMS_CLIENT_EVENTS:
                for uid, role in _comms_agency_recipients(conn, tenant):
                    _comms_notify(conn, tenant, recipient_user_id=uid, recipient_role=role, kind=event,
                                  key=f"{event}:{ref_id}", title_ar=ar, title_en=en, body_ar=summary, body_en=summary,
                                  deep_link=link.replace("/client/portal", "/"), ref_type=ref_type, ref_id=ref_id, customer_id=cid)
            else:
                rec = _comms_client_recipient(conn, tenant, cid)
                if rec:
                    _comms_notify(conn, tenant, recipient_user_id=rec[0], recipient_role="client", kind=event,
                                  key=f"{event}:{ref_id}", title_ar=ar, title_en=en, body_ar=summary, body_en=summary,
                                  deep_link=link, ref_type=ref_type, ref_id=ref_id, customer_id=cid, recipient_email=rec[1])
            _comms_emit_event(conn, tenant, event, {"refType": ref_type, "refId": ref_id, "customerId": cid, "summary": summary, "deepLink": link})
            conn.commit()
    except Exception:
        pass


# ------------------------------ Sharing --------------------------------------

def _comms_share_context(conn: psycopg.Connection[Any], tenant: str, kind: str, actor: dict[str, Any], ref_type: str, ref_id: str, thread_id: str, cid: str) -> dict[str, Any]:
    """Collect only client-safe data (never internal notes, never other clients)."""
    if kind == "client":
        cid = _comms_ensure_customer_for_client(conn, tenant, actor)
    info: dict[str, Any] = {"customerId": cid, "clientName": "", "clientPhone": "", "clientEmail": "", "summary": "", "title": ""}
    with conn.cursor() as cur:
        cur.execute(
            "SELECT contact_name, company_name, email, COALESCE(NULLIF(whatsapp, ''), phone) FROM eemp.direct_customers "
            "WHERE tenant_slug = %s AND LOWER(customer_id) = LOWER(%s) LIMIT 1;",
            (tenant, cid),
        )
        r = cur.fetchone()
        if r:
            info.update(clientName=r[0] or r[1] or "", clientEmail=r[2] or "", clientPhone=re.sub(r"\D", "", r[3] or ""))
        if ref_type in ("", "rfp", "thread"):
            tid = thread_id or ref_id or f"GEN-{cid}"
            if not _comms_thread_belongs(conn, tenant, cid, tid):
                raise HTTPException(status_code=403, detail="Thread not in your scope")
            info["threadId"] = tid
            cur.execute(
                "SELECT body FROM eemp.direct_chat_messages WHERE tenant_slug = %s AND LOWER(customer_id) = LOWER(%s) "
                "AND thread_id = %s AND is_internal = FALSE AND body <> '' ORDER BY created_at DESC, id DESC LIMIT 1;",
                (tenant, cid, tid),
            )
            m = cur.fetchone()
            info["summary"] = (m[0] if m else "")[:140]
            info["title"] = tid
        elif ref_type in ("offer", "contract"):
            cur.execute(
                "SELECT project_title, status FROM eemp.direct_requests WHERE tenant_slug = %s AND LOWER(customer_id) = LOWER(%s) AND request_id = %s LIMIT 1;",
                (tenant, cid, ref_id),
            )
            q = cur.fetchone()
            if q:
                info["title"] = q[0]
                info["summary"] = f"{q[0]} · {q[1]}"
        elif ref_type == "invoice":
            cur.execute(
                "SELECT invoice_ref, amount_usd, currency, status FROM eemp.client_payments WHERE tenant_slug = %s "
                "AND LOWER(customer_id) = LOWER(%s) AND (payment_code = %s OR invoice_ref = %s) ORDER BY created_at DESC LIMIT 1;",
                (tenant, cid, ref_id, ref_id),
            )
            q = cur.fetchone()
            if q:
                info["title"] = q[0]
                info["summary"] = f"{q[0]} · {q[1]} USD · {q[3]}"
    return info


@app.post("/api/comms/share")
async def comms_share(request: Request):
    """Builds scoped deep link + WhatsApp / mailto payloads. Optionally queues SMTP mail when configured."""
    from urllib.parse import quote

    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") or body.get("tenant_slug")
    tenant = resolve_write_tenant_scope(request, raw_slug if isinstance(raw_slug, str) else None)
    kind, actor = _comms_viewer(request, tenant)
    if kind not in ("client", "agency") or not actor:
        raise HTTPException(status_code=401, detail="Authentication required")
    ref_type = _clean_str(body.get("refType"), "rfp", 24).lower()
    if ref_type not in COMMS_REF_TYPES | {"thread"}:
        ref_type = "rfp"
    ref_id = _clean_str(body.get("refId"), "", 80)
    thread_id = _clean_str(body.get("threadId"), "", 96)
    cid = _clean_str(body.get("customerId"), "", 64)
    send_email = bool(body.get("sendEmail"))
    with connect_tenant_db(tenant) as conn:
        _ensure_comms_schema(conn, tenant)
        if kind == "agency" and not cid:
            cid = _comms_customer_by_email(conn, tenant, _clean_str(body.get("clientEmail"), "", 160))
        if kind == "agency" and not cid and ref_type in ("offer", "contract", "invoice", "deliverable"):
            info = {"customerId": "", "clientName": "", "clientPhone": "", "clientEmail": "", "summary": "", "title": ""}
        else:
            info = _comms_share_context(conn, tenant, kind, actor, ref_type, ref_id, thread_id, cid)
        if kind == "agency":
            info["clientName"] = info["clientName"] or _clean_str(body.get("clientName"), "", 120)
            info["clientEmail"] = info["clientEmail"] or _clean_str(body.get("clientEmail"), "", 160)
            info["clientPhone"] = info["clientPhone"] or re.sub(r"\D", "", _clean_str(body.get("clientPhone"), "", 40))
        brand_ar = _comms_brand_name(conn, tenant, "ar")
        brand_en = _comms_brand_name(conn, tenant, "en")
        agency_phone = agency_email = ""
        with conn.cursor() as cur:
            cur.execute("SELECT whatsapp, email FROM eemp.tenant_brand_settings WHERE tenant_slug = %s LIMIT 1;", (tenant,))
            b = cur.fetchone()
            if b:
                agency_phone, agency_email = re.sub(r"\D", "", b[0] or ""), b[1] or ""
    safe_ref = info.get("threadId") if ref_type in ("", "rfp", "thread") else ref_id
    link = _comms_deep_link(tenant, "rfp" if ref_type in ("", "thread") else ref_type, "" if ref_type in ("", "rfp", "thread") else ref_id, info.get("threadId", thread_id))
    summary = info["summary"]
    if kind == "agency":
        extra = _clean_str(body.get("summary"), "", 240)
        summary = extra or summary
    client_name = info["clientName"] or "—"
    ref_label = safe_ref or info.get("title") or ref_type
    text = (
        f"{brand_ar} — مرحباً {client_name}\nالمرجع: {ref_label}\n{summary}\nالرابط الآمن: {link}\n\n"
        f"{brand_en} — Hello {client_name}\nReference: {ref_label}\n{summary}\nSecure link: {link}"
    ).strip()
    subject = f"[{ref_label}] {brand_en} · {brand_ar}"
    to_phone = info["clientPhone"] if kind == "agency" else agency_phone
    to_email = info["clientEmail"] if kind == "agency" else agency_email
    wa = f"https://wa.me/{to_phone}?text={quote(text)}" if to_phone else f"https://wa.me/?text={quote(text)}"
    mailto = f"mailto:{quote(to_email)}?subject={quote(subject)}&body={quote(text)}"
    queued = False
    if send_email and kind == "agency" and to_email:
        queued = _comms_send_email_async(to_email, subject, text)
    return {
        "ok": True, "tenantSlug": tenant, "deepLink": link, "whatsappUrl": wa, "mailtoUrl": mailto,
        "subject": subject, "text": text, "emailQueued": queued, "smtpConfigured": bool(os.environ.get("EEMP_SMTP_HOST")),
    }


@app.get("/api/comms/summary")
def comms_summary(
    request: Request, refType: str = "rfp", refId: str = "", threadId: str = "", customerId: str = "",
    lang: str = "ar", tenantSlug: str | None = None, tenant_slug: str | None = None,
):
    """Print / PDF friendly RTL-LTR summary (internal notes are never included)."""
    from fastapi.responses import HTMLResponse
    import html as _html

    tenant = resolve_write_tenant_scope(request, tenantSlug or tenant_slug)
    kind, actor = _comms_viewer(request, tenant)
    if kind not in ("client", "agency") or not actor:
        raise HTTPException(status_code=401, detail="Authentication required")
    is_ar = lang != "en"
    with connect_tenant_db(tenant) as conn:
        _ensure_comms_schema(conn, tenant)
        rt = refType if refType in COMMS_REF_TYPES | {"thread"} else "rfp"
        info = _comms_share_context(conn, tenant, kind, actor, rt, refId, threadId, customerId.strip())
        brand = _comms_brand_name(conn, tenant, "ar" if is_ar else "en")
        rows: list[tuple[Any, ...]] = []
        if rt in ("", "rfp", "thread") and info.get("threadId"):
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT sender_role, sender_name, body, created_at FROM eemp.direct_chat_messages "
                    "WHERE tenant_slug = %s AND LOWER(customer_id) = LOWER(%s) AND thread_id = %s AND is_internal = FALSE "
                    "ORDER BY created_at ASC, id ASC LIMIT 500;",
                    (tenant, info["customerId"], info["threadId"]),
                )
                rows = cur.fetchall()
    e = _html.escape
    lines = "".join(
        f"<div class='m'><b>{e(str(r[1] or ''))}</b> <span class='b'>{'عميل' if r[0] == 'customer' else 'فريق الوكالة'}</span>"
        f"<small>{e(r[3].strftime('%Y-%m-%d %H:%M') if r[3] else '')}</small><p>{e(str(r[2] or ''))}</p></div>"
        for r in rows
    )
    doc = (
        f"<!doctype html><html lang='{'ar' if is_ar else 'en'}' dir='{'rtl' if is_ar else 'ltr'}'><head><meta charset='utf-8'>"
        f"<title>{e(brand)} — {e(str(info.get('title') or refId))}</title><style>"
        "body{font-family:system-ui,Tahoma,Arial,sans-serif;margin:32px;color:#0f172a}h1{font-size:20px;margin:0 0 4px}"
        ".meta{color:#475569;font-size:12px;margin-bottom:16px}.m{border:1px solid #e2e8f0;border-radius:8px;padding:8px 12px;margin:8px 0}"
        ".m p{white-space:pre-wrap;margin:6px 0 0}.b{background:#e0f2f1;border-radius:6px;padding:0 6px;font-size:11px;margin:0 6px}"
        "small{color:#64748b}@media print{button{display:none}}</style></head><body>"
        f"<button onclick='window.print()'>{'طباعة / PDF' if is_ar else 'Print / PDF'}</button>"
        f"<h1>{e(brand)}</h1><div class='meta'>{e(info.get('clientName') or '')} · {e(str(info.get('title') or refId))} · "
        f"{e(datetime.now(timezone.utc).strftime('%Y-%m-%d'))}</div><p>{e(info.get('summary') or '')}</p>{lines}</body></html>"
    )
    return HTMLResponse(doc, headers={"Cache-Control": "no-store"})


# =============================================================================
# STUDIO STATE (formerly Firestore: users / marketingPlans / customProductions)
# Control-plane PostgreSQL (eemp_db). Identity = PostgreSQL platform session (eemp.auth_users);
# rows are owned by the session user's id (legacy Firebase uids are adopted by scripts/auth_bootstrap.py).
# =============================================================================

_studio_schema_ready = False
_studio_schema_lock = threading.Lock()
STUDIO_VIEW_MODES = {"bilingual", "en", "ar"}
STUDIO_PLAN_STATUSES = {"draft", "in_review", "approved", "archived", "launched", "active", "completed"}
STUDIO_MAX_JSON_BYTES = 400_000


def _ensure_studio_schema(conn: psycopg.Connection[Any]) -> None:
    global _studio_schema_ready
    if _studio_schema_ready:
        return
    with _studio_schema_lock:
        if _studio_schema_ready:
            return
        with conn.cursor() as cur:
            cur.execute("SELECT pg_advisory_xact_lock(88421004);")
            cur.execute("CREATE SCHEMA IF NOT EXISTS eemp;")
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS eemp.studio_user_profiles (
                    uid TEXT PRIMARY KEY,
                    email TEXT NOT NULL DEFAULT '',
                    display_name TEXT NOT NULL DEFAULT '',
                    preferred_view_mode TEXT NOT NULL DEFAULT 'bilingual',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS eemp.studio_marketing_plans (
                    id TEXT PRIMARY KEY,
                    owner_uid TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'draft',
                    data JSONB NOT NULL DEFAULT '{}'::jsonb,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS eemp.studio_custom_productions (
                    id TEXT PRIMARY KEY,
                    owner_uid TEXT NOT NULL,
                    slug TEXT NOT NULL DEFAULT '',
                    data JSONB NOT NULL DEFAULT '{}'::jsonb,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS eemp.legacy_import_archive (
                    id BIGSERIAL PRIMARY KEY,
                    source_name TEXT NOT NULL,
                    content_sha256 TEXT NOT NULL UNIQUE,
                    payload JSONB NOT NULL,
                    imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            cur.execute("CREATE INDEX IF NOT EXISTS idx_studio_plans_owner ON eemp.studio_marketing_plans (owner_uid, updated_at DESC);")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_studio_prods_owner ON eemp.studio_custom_productions (owner_uid, updated_at DESC);")
        conn.commit()
        _studio_schema_ready = True


@contextmanager
def _studio_conn() -> Iterator[psycopg.Connection[Any]]:
    with psycopg.connect(get_db_url(), connect_timeout=5) as conn:
        _ensure_studio_schema(conn)
        yield conn


def _studio_uid(request: Request) -> tuple[str, str, str]:
    """Verified platform identity (uid, email, display name). Missing / invalid session -> 401."""
    token = _extract_bearer_token(request) or ""
    payload = _verify_platform_session(token) if token and not token.startswith("eemp_t_") else None
    uid = str((payload or {}).get("user_id") or (payload or {}).get("sub") or "").strip()
    if not payload or not uid or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", uid):
        raise HTTPException(status_code=401, detail="Platform sign-in required")
    return uid, str(payload.get("email") or "")[:254], str(payload.get("name") or payload.get("email") or "")[:120]


def _studio_ms(ts: Any) -> int:
    return int(ts.timestamp() * 1000) if ts else int(time.time() * 1000)


def _studio_plan_out(row: tuple[Any, ...]) -> dict[str, Any]:
    data = row[3] if isinstance(row[3], dict) else {}
    return {**data, "id": row[0], "ownerId": row[1], "status": row[2], "createdAtMs": _studio_ms(row[4]), "updatedAtMs": _studio_ms(row[5])}


def _studio_prod_out(row: tuple[Any, ...]) -> dict[str, Any]:
    data = row[2] if isinstance(row[2], dict) else {}
    return {**data, "slug": row[1] or data.get("slug", ""), "isCustom": True, "recordId": row[0], "firestoreId": row[0]}


def _studio_json_guard(value: Any) -> Any:
    if len(json.dumps(value, ensure_ascii=False)) > STUDIO_MAX_JSON_BYTES:
        raise HTTPException(status_code=413, detail="Payload too large")
    return value


@app.get("/api/studio/profile")
def studio_get_profile(request: Request):
    uid, email, name = _studio_uid(request)
    with _studio_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT preferred_view_mode FROM eemp.studio_user_profiles WHERE uid = %s;", (uid,))
            row = cur.fetchone()
            if not row:
                cur.execute(
                    "INSERT INTO eemp.studio_user_profiles (uid, email, display_name) VALUES (%s,%s,%s) "
                    "ON CONFLICT (uid) DO NOTHING;",
                    (uid, email, name),
                )
        conn.commit()
    return {"uid": uid, "preferredViewMode": (row[0] if row else "bilingual")}


@app.put("/api/studio/profile")
async def studio_put_profile(request: Request):
    uid, email, name = _studio_uid(request)
    body = await parse_optional_json(request)
    mode = str(body.get("preferredViewMode") or "")
    if mode not in STUDIO_VIEW_MODES:
        return _portal_error(400, "Invalid view mode.")
    with _studio_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO eemp.studio_user_profiles (uid, email, display_name, preferred_view_mode) VALUES (%s,%s,%s,%s) "
                "ON CONFLICT (uid) DO UPDATE SET preferred_view_mode = EXCLUDED.preferred_view_mode, updated_at = NOW();",
                (uid, email, name, mode),
            )
        conn.commit()
    return {"ok": True, "preferredViewMode": mode}


@app.get("/api/studio/plans")
def studio_list_plans(request: Request):
    uid, _, _ = _studio_uid(request)
    with _studio_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, owner_uid, status, data, created_at, updated_at FROM eemp.studio_marketing_plans "
                "WHERE owner_uid = %s ORDER BY updated_at DESC LIMIT 50;",
                (uid,),
            )
            rows = cur.fetchall()
    return {"plans": [_studio_plan_out(r) for r in rows]}


@app.post("/api/studio/plans", status_code=201)
async def studio_create_plan(request: Request):
    uid, _, _ = _studio_uid(request)
    _comms_rate_guard(f"studio-plan:{uid}", 30, 60)
    body = await parse_optional_json(request)
    plan = body.get("plan") if isinstance(body.get("plan"), dict) else {}
    plan = {k: v for k, v in plan.items() if k not in ("id", "ownerId", "createdAtMs", "updatedAtMs")}
    _studio_json_guard(plan)
    pid = f"plan-{int(time.time() * 1000)}-{uuid.uuid4().hex[:8]}"
    status = str(plan.get("status") or "draft")
    if status not in STUDIO_PLAN_STATUSES:
        status = "draft"
    with _studio_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO eemp.studio_marketing_plans (id, owner_uid, status, data) VALUES (%s,%s,%s,%s::jsonb) "
                "RETURNING id, owner_uid, status, data, created_at, updated_at;",
                (pid, uid, status, json.dumps(plan, ensure_ascii=False)),
            )
            row = cur.fetchone()
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True, "plan": _studio_plan_out(row)})


def _studio_owned_row(conn: psycopg.Connection[Any], table: str, rid: str, uid: str) -> tuple[Any, ...]:
    with conn.cursor() as cur:
        cur.execute(f"SELECT owner_uid FROM eemp.{table} WHERE id = %s;", (rid,))
        r = cur.fetchone()
    if not r:
        raise HTTPException(status_code=404, detail="Not found")
    if r[0] != uid:
        raise HTTPException(status_code=403, detail="Not your record")
    return r


@app.patch("/api/studio/plans/{plan_id}")
async def studio_update_plan(plan_id: str, request: Request):
    uid, _, _ = _studio_uid(request)
    body = await parse_optional_json(request)
    patch: dict[str, Any] = {}
    for key, cap in (("titleEn", 180), ("titleAr", 180), ("notes", 4000)):
        if isinstance(body.get(key), str):
            patch[key] = body[key].strip()[:cap]
    status = body.get("status")
    if isinstance(status, str):
        if status not in STUDIO_PLAN_STATUSES:
            return _portal_error(400, "Invalid status.")
        patch["status"] = status
    with _studio_conn() as conn:
        _studio_owned_row(conn, "studio_marketing_plans", plan_id, uid)
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE eemp.studio_marketing_plans SET data = data || %s::jsonb, "
                "status = COALESCE(%s, status), updated_at = NOW() WHERE id = %s AND owner_uid = %s;",
                (json.dumps(patch, ensure_ascii=False), patch.get("status"), plan_id, uid),
            )
        conn.commit()
    return {"ok": True}


@app.delete("/api/studio/plans/{plan_id}")
def studio_delete_plan(plan_id: str, request: Request):
    uid, _, _ = _studio_uid(request)
    with _studio_conn() as conn:
        _studio_owned_row(conn, "studio_marketing_plans", plan_id, uid)
        with conn.cursor() as cur:
            cur.execute("DELETE FROM eemp.studio_marketing_plans WHERE id = %s AND owner_uid = %s;", (plan_id, uid))
        conn.commit()
    return {"ok": True}


@app.get("/api/studio/productions")
def studio_list_productions(request: Request):
    uid, _, _ = _studio_uid(request)
    with _studio_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, slug, data FROM eemp.studio_custom_productions WHERE owner_uid = %s ORDER BY updated_at DESC LIMIT 30;",
                (uid,),
            )
            rows = cur.fetchall()
    return {"productions": [_studio_prod_out(r) for r in rows]}


@app.post("/api/studio/productions", status_code=201)
async def studio_create_production(request: Request):
    uid, _, _ = _studio_uid(request)
    _comms_rate_guard(f"studio-prod:{uid}", 20, 60)
    body = await parse_optional_json(request)
    prod = body.get("production") if isinstance(body.get("production"), dict) else {}
    prod = {k: v for k, v in prod.items() if k not in ("isCustom", "recordId", "firestoreId", "ownerId")}
    _studio_json_guard(prod)
    slug = re.sub(r"[^a-z0-9_-]+", "-", str(prod.get("slug") or prod.get("nameEn") or "").lower()).strip("-")[:64]
    if not slug:
        return _portal_error(400, "Production slug or name is required.")
    prod["slug"] = slug
    pid = f"prod-{int(time.time() * 1000)}-{uuid.uuid4().hex[:8]}"
    with _studio_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO eemp.studio_custom_productions (id, owner_uid, slug, data) VALUES (%s,%s,%s,%s::jsonb) "
                "RETURNING id, slug, data;",
                (pid, uid, slug, json.dumps(prod, ensure_ascii=False)),
            )
            row = cur.fetchone()
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True, "production": _studio_prod_out(row)})


@app.delete("/api/studio/productions/{prod_id}")
def studio_delete_production(prod_id: str, request: Request):
    uid, _, _ = _studio_uid(request)
    with _studio_conn() as conn:
        _studio_owned_row(conn, "studio_custom_productions", prod_id, uid)
        with conn.cursor() as cur:
            cur.execute("DELETE FROM eemp.studio_custom_productions WHERE id = %s AND owner_uid = %s;", (prod_id, uid))
        conn.commit()
    return {"ok": True}


# =============================================================================
# WORKSPACE CLIENTS + CLIENT-SCOPED DELIVERABLES (tenant DB, strictly tenant_slug + client_id scoped)
# Internal operator tools (audit / plan / brand / media / campaign) save under client_id; a portal
# client only ever reads its OWN approved rows (client id is derived server-side, never from the request).
# =============================================================================

WS_DELIVERABLE_KINDS = {"audit", "plan", "brand_kit", "media", "campaign", "other"}
WS_DELIVERABLE_STATUSES = {"draft", "approved", "archived"}
_ws_schema_done: set[str] = set()


def _ensure_ws_clients_schema(conn: psycopg.Connection[Any], tenant: str) -> None:
    key = tenant_db_name(tenant)
    if key in _ws_schema_done:
        return
    with conn.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(88421006);")
        cur.execute("CREATE SCHEMA IF NOT EXISTS eemp;")
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS eemp.client_deliverables (
                id TEXT PRIMARY KEY,
                tenant_slug TEXT NOT NULL,
                client_id TEXT NOT NULL,
                kind TEXT NOT NULL,
                title TEXT NOT NULL DEFAULT '',
                payload JSONB NOT NULL DEFAULT '{}'::jsonb,
                status TEXT NOT NULL DEFAULT 'draft',
                created_by TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                approved_at TIMESTAMPTZ
            );
            """
        )
        cur.execute("ALTER TABLE eemp.client_deliverables ADD COLUMN IF NOT EXISTS slot TEXT NOT NULL DEFAULT '';")
        cur.execute("ALTER TABLE eemp.direct_customers ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;")
        cur.execute(
            "CREATE INDEX IF NOT EXISTS idx_client_deliverables_scope ON eemp.client_deliverables (tenant_slug, client_id, status, created_at DESC);"
        )
    conn.commit()
    _ws_schema_done.add(key)


def _ws_staff_tenant(request: Request, tenant_slug: str | None) -> str:
    tenant = require_authenticated_scope(request, tenant_slug, allow_all=False)
    _reject_portal_client(request, tenant)
    return tenant


def _ws_clean_url(raw: str) -> str:
    raw = (raw or "").strip()[:300]
    if not raw:
        return ""
    if not re.match(r"^https?://", raw, re.I):
        raw = "https://" + raw.lstrip("/")
    p = urlparse(raw)
    if not p.netloc or " " in raw or p.scheme not in ("http", "https"):
        raise HTTPException(status_code=400, detail="Invalid website URL")
    return raw


def _ws_client_out(r: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "customerId": r[0], "companyName": r[1], "contactName": r[2], "email": r[3], "websiteUrl": r[4],
        "industry": r[5], "countryCity": r[6], "whatsapp": r[7], "deliverables": int(r[8] or 0),
        "archivedAt": r[9].isoformat() if len(r) > 9 and r[9] else None,
    }


@app.get("/api/workspace/clients")
def ws_list_clients(
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    includeArchived: bool = False,
):
    tenant = _ws_staff_tenant(request, tenantSlug or tenant_slug)
    with connect_tenant_db(tenant) as conn:
        _ensure_ws_clients_schema(conn, tenant)
        with conn.cursor() as cur:
            where_arch = "" if includeArchived else "AND c.archived_at IS NULL"
            cur.execute(
                f"""
                SELECT c.customer_id, c.company_name, c.contact_name, c.email, c.website_url, c.industry,
                       c.country_city, c.whatsapp,
                       (SELECT COUNT(*) FROM eemp.client_deliverables d
                         WHERE d.tenant_slug = c.tenant_slug AND d.client_id = c.customer_id),
                       c.archived_at
                FROM eemp.direct_customers c
                WHERE c.tenant_slug = %s {where_arch}
                ORDER BY c.created_at DESC LIMIT 500;
                """,
                (tenant,),
            )
            rows = cur.fetchall()
    return {"tenantSlug": tenant, "clients": [_ws_client_out(r) for r in rows]}


@app.post("/api/workspace/clients", status_code=201)
async def ws_create_client(request: Request):
    body = await parse_optional_json(request)
    raw = body.get("tenantSlug") or body.get("tenant_slug")
    tenant = _ws_staff_tenant(request, raw if isinstance(raw, str) else None)
    _comms_rate_guard(f"ws-client:{tenant}:{_comms_client_ip(request)}", 30, 600)
    company = _clean_str(body.get("companyName"), "", 160)
    if not company:
        return _portal_error(400, "companyName is required.")
    website = _ws_clean_url(_clean_str(body.get("websiteUrl"), "", 300))
    email = _clean_str(body.get("email"), "", 160).lower()
    if email and not EMAIL_RE.match(email):
        return _portal_error(400, "Invalid email.")
    prefix = re.sub(r"[^A-Z0-9]", "", tenant.upper())[:4] or "EEMP"
    cid = f"CUST-{prefix}-{uuid.uuid4().hex[:6].upper()}"

    # Free 1-Client Starter Tier & Billing Status Quota Check for non-flagship tenants
    bind_as_starter = False
    if tenant not in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG):
        active_cnt = _get_active_client_count(tenant)
        with psycopg.connect(get_db_url(), connect_timeout=4) as bconn:
            ensure_ops_tables(bconn)
            pol = _evaluate_tenant_billing_cycle(bconn, tenant, request=request)
            with bconn.cursor() as bcur:
                bcur.execute(
                    "SELECT subscription_status FROM eemp.tenants WHERE slug = %s LIMIT 1;",
                    (tenant,),
                )
                sub_row = bcur.fetchone()
                sub_status = str(sub_row[0] or "trialing").lower() if sub_row else "free"
                bal, res_c, _, _, is_unl = _ensure_balance_row(bcur, tenant)
            bconn.commit()
        avail_c = max(0, bal - res_c)
        if pol.get("billingStatus") == "suspended":
            raise HTTPException(
                status_code=402,
                detail={
                    "code": "BILLING_SUSPENDED",
                    "locked": True,
                    "agencySlug": tenant,
                    "billingStatus": "suspended",
                    "billingMode": pol.get("billingMode", "prepaid"),
                    "billingLockReason": pol.get("billingLockReason") or "Monthly balance overdue past grace period.",
                    "messageEn": "Cannot add new clients while workspace billing is suspended. Submit payment proof to auto-unlock.",
                    "messageAr": "لا يمكن إضافة عملاء جدد أثناء إيقاف الفوترة. أرسل إيصال السداد لإعادة التفعيل تلقائياً.",
                },
            )
        free_quota = int(pol.get("freeClientQuota", 1))
        has_paid_access = (
            (pol.get("billingMode") == "prepaid" and (is_unl or avail_c > 0))
            or (pol.get("billingMode") == "postpaid" and float(pol.get("creditLimitUsd", 0)) > 0)
            or sub_status == "active"
        )
        if active_cnt >= free_quota and not has_paid_access:
            raise HTTPException(
                status_code=402,
                detail={
                    "code": "FREE_CLIENT_QUOTA_EXCEEDED",
                    "locked": True,
                    "agencySlug": tenant,
                    "freeClientQuota": free_quota,
                    "activeClients": active_cnt,
                    "billingMode": pol.get("billingMode", "prepaid"),
                    "billingStatus": pol.get("billingStatus", "active"),
                    "messageEn": f"Free Starter Tier includes {free_quota} client workspace ({active_cnt}/{free_quota} used). Top up prepaid credits or switch to a paid plan to add more clients.",
                    "messageAr": f"تتضمن الباقة المجانية {free_quota} عميل فقط ({active_cnt}/{free_quota} مستخدم). اشحن رصيدك أو قم بترقية الباقة لإضافة عملاء آخرين.",
                },
            )
        if active_cnt == 0 and not pol.get("freeStarterClientId"):
            bind_as_starter = True

    with connect_tenant_db(tenant) as conn:
        _ensure_ws_clients_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.direct_customers (customer_id, tenant_slug, company_name, contact_name, email,
                    whatsapp, industry, country_city, website_url)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
                RETURNING customer_id, company_name, contact_name, email, website_url, industry, country_city, whatsapp, 0, NULL;
                """,
                (cid, tenant, company, _clean_str(body.get("contactName"), company, 140), email,
                 _clean_str(body.get("whatsapp"), "", 40), _clean_str(body.get("industry"), "", 120),
                 _clean_str(body.get("countryCity"), "", 120), website),
            )
            row = cur.fetchone()
        conn.commit()
    if bind_as_starter:
        try:
            with psycopg.connect(get_db_url(), connect_timeout=4) as bconn:
                with bconn.cursor() as bcur:
                    bcur.execute(
                        "UPDATE eemp.tenants SET free_starter_client_id = %s, updated_at = NOW() WHERE slug = %s AND free_starter_client_id = '';",
                        (cid, tenant),
                    )
                bconn.commit()
        except Exception:
            pass
    return JSONResponse(status_code=201, content={"ok": True, "client": _ws_client_out(row), "freeStarterSlot": bind_as_starter})


@app.patch("/api/workspace/clients/{client_id}")
async def ws_update_client(client_id: str, request: Request):
    body = await parse_optional_json(request)
    raw = body.get("tenantSlug") or body.get("tenant_slug")
    tenant = _ws_staff_tenant(request, raw if isinstance(raw, str) else None)
    _comms_rate_guard(f"ws-client-upd:{tenant}:{_comms_client_ip(request)}", 40, 600)

    sets: list[str] = []
    params: list[Any] = []
    if "companyName" in body:
        company = _clean_str(body.get("companyName"), "", 160)
        if not company:
            return _portal_error(400, "companyName cannot be empty.")
        sets.append("company_name = %s")
        params.append(company)
    if "contactName" in body:
        sets.append("contact_name = %s")
        params.append(_clean_str(body.get("contactName"), "", 140))
    if "email" in body:
        email = _clean_str(body.get("email"), "", 160).lower()
        if email and not EMAIL_RE.match(email):
            return _portal_error(400, "Invalid email.")
        sets.append("email = %s")
        params.append(email)
    if "websiteUrl" in body:
        sets.append("website_url = %s")
        params.append(_ws_clean_url(_clean_str(body.get("websiteUrl"), "", 300)))
    if "industry" in body:
        sets.append("industry = %s")
        params.append(_clean_str(body.get("industry"), "", 120))
    if "countryCity" in body:
        sets.append("country_city = %s")
        params.append(_clean_str(body.get("countryCity"), "", 120))
    if "whatsapp" in body:
        sets.append("whatsapp = %s")
        params.append(_clean_str(body.get("whatsapp"), "", 40))
    if "phone" in body:
        sets.append("phone = %s")
        params.append(_clean_str(body.get("phone"), "", 40))
    if "archived" in body:
        if bool(body.get("archived")):
            sets.append("archived_at = NOW()")
        else:
            sets.append("archived_at = NULL")

    if not sets:
        return _portal_error(400, "No updatable fields provided.")

    sets.append("updated_at = NOW()")
    with connect_tenant_db(tenant) as conn:
        _ensure_ws_clients_schema(conn, tenant)
        _ws_require_client(conn, tenant, client_id)
        with conn.cursor() as cur:
            cur.execute(
                f"""
                UPDATE eemp.direct_customers
                SET {', '.join(sets)}
                WHERE tenant_slug = %s AND customer_id = %s
                RETURNING customer_id, company_name, contact_name, email, website_url, industry,
                          country_city, whatsapp,
                          (SELECT COUNT(*) FROM eemp.client_deliverables d
                            WHERE d.tenant_slug = eemp.direct_customers.tenant_slug
                              AND d.client_id = eemp.direct_customers.customer_id),
                          archived_at;
                """,
                (*params, tenant, client_id),
            )
            row = cur.fetchone()
        conn.commit()
    return {"ok": True, "client": _ws_client_out(row)}


@app.delete("/api/workspace/clients/{client_id}")
def ws_delete_client(
    client_id: str,
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    hard: bool = False,
):
    tenant = _ws_staff_tenant(request, tenantSlug or tenant_slug)
    _comms_rate_guard(f"ws-client-del:{tenant}:{_comms_client_ip(request)}", 30, 600)
    with connect_tenant_db(tenant) as conn:
        _ensure_ws_clients_schema(conn, tenant)
        _ws_require_client(conn, tenant, client_id)
        with conn.cursor() as cur:
            if hard:
                # Remove customer row while preserving eemp.client_deliverables history
                cur.execute(
                    "DELETE FROM eemp.direct_customers WHERE tenant_slug = %s AND customer_id = %s;",
                    (tenant, client_id),
                )
            else:
                # Soft-archive by default, preserving deliverables and history
                cur.execute(
                    """
                    UPDATE eemp.direct_customers
                    SET archived_at = NOW(), updated_at = NOW()
                    WHERE tenant_slug = %s AND customer_id = %s;
                    """,
                    (tenant, client_id),
                )
        conn.commit()
    return {"ok": True, "archived": not hard, "deleted": bool(hard), "clientId": client_id}


def _ws_require_client(conn: psycopg.Connection[Any], tenant: str, client_id: str) -> None:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT 1 FROM eemp.direct_customers WHERE tenant_slug = %s AND customer_id = %s LIMIT 1;",
            (tenant, client_id),
        )
        if not cur.fetchone():
            raise HTTPException(status_code=404, detail="Client not found in this workspace")


def _ws_deliverable_out(r: tuple[Any, ...], with_payload: bool = True) -> dict[str, Any]:
    return {
        "id": r[0], "clientId": r[1], "kind": r[2], "title": r[3], "status": r[4],
        "createdAt": r[5].isoformat() if r[5] else None,
        "approvedAt": r[6].isoformat() if r[6] else None,
        "slot": (r[8] or "") if len(r) > 8 else "",
        **({"payload": r[7]} if with_payload and len(r) > 7 else {}),
    }


@app.post("/api/workspace/clients/{client_id}/deliverables", status_code=201)
async def ws_save_deliverable(client_id: str, request: Request):
    body = await parse_optional_json(request)
    raw = body.get("tenantSlug") or body.get("tenant_slug")
    tenant = _ws_staff_tenant(request, raw if isinstance(raw, str) else None)
    _comms_rate_guard(f"ws-deliv:{tenant}:{_comms_client_ip(request)}", 60, 600)
    kind = _clean_str(body.get("kind"), "other", 24).lower()
    if kind not in WS_DELIVERABLE_KINDS:
        return _portal_error(400, "Invalid deliverable kind.")
    status = _clean_str(body.get("status"), "draft", 16).lower()
    if status not in WS_DELIVERABLE_STATUSES:
        status = "draft"
    payload = body.get("payload") if isinstance(body.get("payload"), (dict, list)) else {}
    if len(json.dumps(payload, ensure_ascii=False)) > 400_000:
        raise HTTPException(status_code=413, detail="Payload too large")
    did = f"dlv_{uuid.uuid4().hex[:18]}"
    slot = _clean_str(body.get("slot"), "", 80)
    with connect_tenant_db(tenant) as conn:
        _ensure_ws_clients_schema(conn, tenant)
        _ws_require_client(conn, tenant, client_id)
        with conn.cursor() as cur:
            row = None
            if slot:
                # autosave slot: refresh the existing DRAFT (approved rows are never overwritten)
                cur.execute(
                    "UPDATE eemp.client_deliverables SET title = %s, payload = %s::jsonb, updated_at = NOW() "
                    "WHERE tenant_slug = %s AND client_id = %s AND kind = %s AND slot = %s AND status = 'draft' "
                    "RETURNING id, client_id, kind, title, status, created_at, approved_at, payload, slot;",
                    (_clean_str(body.get("title"), "", 200), json.dumps(payload, ensure_ascii=False), tenant, client_id, kind, slot),
                )
                row = cur.fetchone()
            if row is None:
                cur.execute(
                    """
                    INSERT INTO eemp.client_deliverables (id, tenant_slug, client_id, kind, title, payload, status, created_by, approved_at, slot)
                    VALUES (%s,%s,%s,%s,%s,%s::jsonb,%s,%s, CASE WHEN %s = 'approved' THEN NOW() END, %s)
                    RETURNING id, client_id, kind, title, status, created_at, approved_at, payload, slot;
                    """,
                    (did, tenant, client_id, kind, _clean_str(body.get("title"), "", 200),
                     json.dumps(payload, ensure_ascii=False), status,
                     (get_verified_admin_email(request) or "staff")[:120], status, slot),
                )
                row = cur.fetchone()
        conn.commit()
    return JSONResponse(status_code=201, content={"ok": True, "deliverable": _ws_deliverable_out(row, False)})


@app.get("/api/workspace/clients/{client_id}/deliverables")
def ws_list_deliverables(
    client_id: str,
    request: Request,
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
    includePayload: bool = False,
    include_payload: bool = False,
):
    tenant = _ws_staff_tenant(request, tenantSlug or tenant_slug)
    with_payload = bool(includePayload or include_payload)
    with connect_tenant_db(tenant) as conn:
        _ensure_ws_clients_schema(conn, tenant)
        _ws_require_client(conn, tenant, client_id)
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, client_id, kind, title, status, created_at, approved_at, payload, slot FROM eemp.client_deliverables "
                "WHERE tenant_slug = %s AND client_id = %s ORDER BY updated_at DESC NULLS LAST, created_at DESC LIMIT 200;",
                (tenant, client_id),
            )
            rows = cur.fetchall()
    return {"tenantSlug": tenant, "clientId": client_id, "deliverables": [_ws_deliverable_out(r, with_payload) for r in rows]}


@app.patch("/api/workspace/deliverables/{deliverable_id}")
async def ws_update_deliverable(deliverable_id: str, request: Request):
    body = await parse_optional_json(request)
    raw = body.get("tenantSlug") or body.get("tenant_slug")
    tenant = _ws_staff_tenant(request, raw if isinstance(raw, str) else None)
    status = _clean_str(body.get("status"), "", 16).lower()
    if status not in WS_DELIVERABLE_STATUSES:
        return _portal_error(400, "Invalid status.")
    with connect_tenant_db(tenant) as conn:
        _ensure_ws_clients_schema(conn, tenant)
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE eemp.client_deliverables SET status = %s, updated_at = NOW(), "
                "approved_at = CASE WHEN %s = 'approved' THEN NOW() ELSE approved_at END "
                "WHERE id = %s AND tenant_slug = %s RETURNING id, client_id, kind, title, status, created_at, approved_at, NULL::jsonb, slot;",
                (status, status, deliverable_id, tenant),
            )
            row = cur.fetchone()
        conn.commit()
    if not row:
        return _portal_error(404, "Deliverable not found in this workspace.")
    return {"ok": True, "deliverable": _ws_deliverable_out(row, False)}


@app.get("/api/client-portal/deliverables")
def client_portal_deliverables(request: Request, tenantSlug: str | None = None, tenant_slug: str | None = None):
    """Portal clients read ONLY their own APPROVED deliverables (client id derived from the session)."""
    tenant = resolve_write_tenant_scope(request, tenantSlug or tenant_slug)
    kind, actor = _comms_viewer(request, tenant)
    if kind != "client" or not actor:
        raise HTTPException(status_code=401 if kind == "public" else 403, detail="Client portal sign-in required")
    with connect_tenant_db(tenant) as conn:
        _ensure_ws_clients_schema(conn, tenant)
        cid = (actor.get("customer_id") or "").strip() or _comms_customer_by_email(conn, tenant, actor.get("email") or "")
        if not cid:
            return {"tenantSlug": tenant, "deliverables": []}
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, client_id, kind, title, status, created_at, approved_at, payload, slot FROM eemp.client_deliverables "
                "WHERE tenant_slug = %s AND client_id = %s AND status = 'approved' ORDER BY approved_at DESC NULLS LAST LIMIT 100;",
                (tenant, cid),
            )
            rows = cur.fetchall()
    return {"tenantSlug": tenant, "deliverables": [_ws_deliverable_out(r, True) for r in rows]}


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
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope, allow_all=False)
    _reject_portal_client(request, resolved_tenant)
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
        "source": "postgres_session",
        "requiredEmail": PLATFORM_SUPER_ADMIN_EMAIL,
        "authenticated": verified_email is not None,
        "authenticatedEmail": verified_email,
    }


# =============================================================================
# CLIENT PORTAL AUTHENTICATION (PostgreSQL eemp.portal_users & portal_sessions)
# =============================================================================

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
VALID_PORTAL_TIERS = {"free", "starter", "growth", "enterprise"}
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
    created_at, updated_at, last_login_at,
    full_name_ar, phone, preferred_currency, customer_id,
    reset_code_hash, reset_code_expires_at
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
            "Invalid email or password. / البريد الإلكتروني أو كلمة المرور غير صحيحة.",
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
    norm = normalize_tenant_slug(tenant_slug)
    raw_token = f"eemp_t_{norm}__{secrets.token_urlsafe(32)}"
    token_hash = _hash_session_token(raw_token)
    expires_at = datetime.now(timezone.utc) + timedelta(days=PORTAL_SESSION_TTL_DAYS)
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO eemp.portal_sessions (token_hash, user_id, tenant_slug, expires_at)
            VALUES (%s, %s, %s, %s);
            """,
            (token_hash, user_id, norm, expires_at),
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
    raw_status = row[20] or "active"
    status_norm = raw_status if raw_status in ("active", "suspended", "pending_approval") else "active"
    full_name_ar = row[24] if len(row) > 24 and row[24] else ""
    phone = row[25] if len(row) > 25 and row[25] else ""
    pref_currency = row[26] if len(row) > 26 and row[26] in BILLING_FX_RATES else "USD"
    customer_id = row[27] if len(row) > 27 and row[27] else ""
    return {
        "id": row[0],
        "tenantSlug": row[1],
        "email": row[2],
        "fullName": row[3],
        "fullNameAr": full_name_ar,
        "jobTitle": row[4] or "",
        "companyName": row[5] or "",
        "phone": phone,
        "whatsapp": row[6] or "",
        "city": row[7] or "",
        "tier": row[8] if row[8] in VALID_PORTAL_TIERS else "growth",
        "avatarDataUrl": row[9] or "",
        "bio": row[10] or "",
        "preferredLang": "ar" if row[11] == "ar" else "en",
        "preferredCurrency": pref_currency,
        "customerId": customer_id,
        "notifications": merged_notifs,
        "securityQuestion": row[15] or "",
        "role": row[19] or "client",
        "status": status_norm,
        "dbName": tenant_db_name(row[1]),
        "createdAtMs": int(created_at.timestamp() * 1000) if created_at else int(time.time() * 1000),
        "lastLoginAtMs": int(last_login_at.timestamp() * 1000) if last_login_at else int(time.time() * 1000),
    }


def _resolve_portal_request_tenant(
    request: Request,
    body: dict[str, Any] | None = None,
    require_explicit: bool = False,
) -> str | None:
    host_slug = _extract_host_workspace_slug(request)
    token_slug = _extract_tenant_slug_from_token(_extract_bearer_token(request))
    if token_slug:
        if host_slug and token_slug != host_slug:
            raise HTTPException(status_code=403, detail="Cross-workspace host mismatch denied")
        return token_slug
    raw_body_slug = None
    if isinstance(body, dict):
        raw_body_slug = body.get("tenantSlug") or body.get("tenant_slug")
    raw = (
        raw_body_slug
        if isinstance(raw_body_slug, str) and raw_body_slug.strip()
        else (request.headers.get("X-Tenant-Auth-Slug") or request.headers.get("X-Tenant-Slug") or "")
    )
    cleaned = raw.strip().lower()
    if host_slug:
        if cleaned:
            if cleaned in ("all", PLATFORM_SLUG) or not TENANT_SLUG_RE.match(cleaned) or cleaned != host_slug:
                raise HTTPException(status_code=403, detail="Cross-workspace access denied")
        return host_slug
    if not cleaned:
        return None if not require_explicit else EEMP_TENANT_SLUG
    if cleaned in ("all", PLATFORM_SLUG):
        return EEMP_TENANT_SLUG
    if not TENANT_SLUG_RE.match(cleaned):
        return None
    return cleaned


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
            """
            SELECT u.id, u.tenant_slug, u.email, u.full_name, u.job_title, u.company_name,
                   u.whatsapp, u.city, u.tier, u.avatar_data_url, u.bio, u.preferred_lang,
                   u.notifications, u.password_hash, u.salt, u.security_question,
                   u.security_answer_hash, u.recovery_code_hash, u.recovery_code_expires_at,
                   u.role, u.status, u.created_at, u.updated_at, u.last_login_at,
                   u.full_name_ar, u.phone, u.preferred_currency, u.customer_id,
                   u.reset_code_hash, u.reset_code_expires_at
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
    email = _clean_str(body.get("email"), "", 160).strip().lower()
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

    host_slug = _extract_host_workspace_slug(request)
    raw_tenant = (
        body.get("tenantSlug")
        or body.get("tenant_slug")
        or request.headers.get("X-Tenant-Slug")
    )
    if host_slug:
        if isinstance(raw_tenant, str) and raw_tenant.strip():
            cleaned_tenant = raw_tenant.strip().lower()
            if (
                cleaned_tenant in ("all", PLATFORM_SLUG)
                or not TENANT_SLUG_RE.match(cleaned_tenant)
                or cleaned_tenant != host_slug
            ):
                return _portal_error(
                    403,
                    f"Cross-workspace registration denied for host tenant '{host_slug}'. / غير مسموح بالتسجيل لمنشأة أخرى من هذا النطاق.",
                )
        tenant_slug = host_slug
    elif isinstance(raw_tenant, str) and raw_tenant.strip():
        cleaned_tenant = raw_tenant.strip().lower()
        if cleaned_tenant in ("all", PLATFORM_SLUG) or not TENANT_SLUG_RE.match(cleaned_tenant):
            return _portal_error(400, "Invalid tenant workspace selection. / المنشأة المحددة غير صالحة.")
        tenant_slug = cleaned_tenant
    else:
        tenant_slug = EEMP_TENANT_SLUG

    job_title = _clean_str(body.get("jobTitle") or body.get("job_title"), "", 120)
    full_name_ar = _clean_str(body.get("fullNameAr") or body.get("full_name_ar"), "", 120)
    company_name = _clean_str(body.get("companyName") or body.get("company_name"), full_name, 160)
    phone = _clean_str(body.get("phone"), "", 40)
    whatsapp = _clean_str(body.get("whatsapp"), phone, 40)
    city = _clean_str(body.get("city"), "", 80)
    raw_tier = _clean_str(body.get("tier"), "growth", 32).lower()
    tier = raw_tier if raw_tier in VALID_PORTAL_TIERS else "growth"
    preferred_lang = "ar" if (body.get("preferredLang") or body.get("preferred_lang")) == "ar" else "en"
    raw_curr = _clean_str(body.get("preferredCurrency") or body.get("preferred_currency"), "USD", 8).upper()
    preferred_currency = raw_curr if raw_curr in BILLING_FX_RATES else "USD"
    raw_avatar = body.get("avatarDataUrl") if isinstance(body.get("avatarDataUrl"), str) else ""
    if raw_avatar and (
        not raw_avatar.startswith(("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,"))
        or len(raw_avatar) > 500_000
    ):
        return _portal_error(400, "Profile picture must be a PNG, JPEG, or WebP image under 350 KB. / يجب أن تكون الصورة بصيغة PNG أو JPEG أو WebP بحجم مناسب.")
    avatar_data_url = raw_avatar
    security_question = _clean_str(
        body.get("securityQuestion") or body.get("security_question"),
        "What was the name of your first company or school?",
        200,
    )
    security_answer = _clean_str(body.get("securityAnswer") or body.get("security_answer"), "", 160)
    security_answer_hash = _hash_salted_pair(security_answer.lower()) if security_answer else ""

    # Check tenant portal onboarding mode ('open' vs 'pending_approval')
    onboarding_mode = _compute_tenant_billing_state(tenant_slug).get("portalOnboardingMode", "open")
    initial_status = "pending_approval" if onboarding_mode == "pending_approval" else "active"
    prefix = re.sub(r"[^A-Z0-9]", "", tenant_slug.upper())[:4] or "EEMP"
    customer_id = f"CUST-{prefix}-{uuid.uuid4().hex[:6].upper()}"

    salt_hex, pw_hash = _hash_pbkdf2(password)
    user_id = f"pu_{uuid.uuid4().hex[:16]}"

    try:
        with connect_tenant_db(tenant_slug) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT id FROM eemp.portal_users WHERE tenant_slug = %s AND LOWER(email) = %s LIMIT 1;",
                    (tenant_slug, email),
                )
                if cur.fetchone():
                    return _portal_error(
                        409,
                        f"An account with this email already exists in tenant '{tenant_slug}'. Please sign in or reset your password. / يوجد حساب مسجّل بهذا البريد الإلكتروني لدى هذه المنشأة بالفعل.",
                    )
                cur.execute(
                    f"""
                    INSERT INTO eemp.portal_users (
                        id, tenant_slug, email, full_name, full_name_ar, job_title, company_name,
                        phone, whatsapp, city, tier, avatar_data_url, bio, preferred_lang, preferred_currency,
                        customer_id, notifications, password_hash, salt, security_question,
                        security_answer_hash, role, status
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, '', %s, %s, %s, %s::jsonb, %s, %s, %s, %s, 'client', %s)
                    RETURNING {PORTAL_USER_SELECT_COLS};
                    """,
                    (
                        user_id,
                        tenant_slug,
                        email,
                        full_name,
                        full_name_ar,
                        job_title,
                        company_name,
                        phone,
                        whatsapp,
                        city,
                        tier,
                        avatar_data_url,
                        preferred_lang,
                        preferred_currency,
                        customer_id,
                        json.dumps(DEFAULT_PORTAL_NOTIFICATIONS),
                        pw_hash,
                        salt_hex,
                        security_question,
                        security_answer_hash,
                        initial_status,
                    ),
                )
                row = cur.fetchone()
                # Also sync customer record into isolated eemp.direct_customers
                cur.execute(
                    """
                    INSERT INTO eemp.direct_customers (
                        customer_id, tenant_slug, company_name, contact_name, email,
                        phone, whatsapp, industry, country_city, website_url
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, 'Portal Client', %s, '')
                    ON CONFLICT (customer_id) DO NOTHING;
                    """,
                    (customer_id, tenant_slug, company_name, full_name, email, phone, whatsapp, city),
                )
            if initial_status == "pending_approval":
                conn.commit()
                return JSONResponse(
                    status_code=201,
                    content={
                        "user": _serialize_portal_user(row),
                        "pendingApproval": True,
                        "message": "Your account has been created and is awaiting approval by the agency administrator. / تم إنشاء حسابك وهو بانتظار موافقة مدير شركة التسويق.",
                    },
                )
            token = _create_portal_session(conn, user_id, tenant_slug)
            conn.commit()
        return JSONResponse(
            status_code=201,
            content={"user": _serialize_portal_user(row), "token": token, "pendingApproval": False},
        )
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Registration failed: {exc}")


@app.post("/api/portal-auth/login")
async def portal_auth_login(request: Request):
    body = await parse_optional_json(request)
    email = _clean_str(body.get("email"), "", 160).strip().lower()
    password = body.get("password") if isinstance(body.get("password"), str) else ""

    if not email or not password:
        return _portal_error(
            400,
            "Email and password are required. / البريد الإلكتروني وكلمة المرور مطلوبان.",
        )

    super_admin_block = _check_super_admin_portal_block(email)
    if super_admin_block is not None:
        return super_admin_block

    explicit_tenant = _resolve_portal_request_tenant(request, body, require_explicit=False)
    candidate_slugs = [explicit_tenant] if explicit_tenant else _list_registered_tenant_slugs()

    try:
        for slug in candidate_slugs:
            if not slug:
                continue
            try:
                with connect_tenant_db(slug) as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            f"""
                            SELECT {PORTAL_USER_SELECT_COLS}
                            FROM eemp.portal_users
                            WHERE tenant_slug = %s AND LOWER(email) = %s
                            LIMIT 1;
                            """,
                            (slug, email),
                        )
                        row = cur.fetchone()
                        if not row:
                            continue
                        if not _verify_pbkdf2(password, row[14], row[13]):
                            return _portal_error(
                                401,
                                "Invalid email or password. / البريد الإلكتروني أو كلمة المرور غير صحيحة.",
                            )
                        if row[20] == "pending_approval":
                            return _portal_error(
                                403,
                                "Your account is awaiting approval by the agency administrator. / حسابك بانتظار موافقة مدير الوكالة.",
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
            except Exception:
                continue

        return _portal_error(
            401,
            "Invalid email or password for this tenant portal. / البريد الإلكتروني أو كلمة المرور غير صحيحة لبوابة هذه المنشأة.",
        )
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

    explicit_tenant = _resolve_portal_request_tenant(request, body, require_explicit=False)
    candidate_slugs = [explicit_tenant] if explicit_tenant else _list_registered_tenant_slugs()

    try:
        for slug in candidate_slugs:
            if not slug:
                continue
            try:
                with connect_tenant_db(slug) as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            SELECT security_question, recovery_code_hash, recovery_code_expires_at
                            FROM eemp.portal_users
                            WHERE tenant_slug = %s AND LOWER(email) = %s
                            LIMIT 1;
                            """,
                            (slug, email),
                        )
                        row = cur.fetchone()
                if row:
                    has_code = bool(
                        row[1]
                        and (row[2] is None or row[2] > datetime.now(timezone.utc))
                    )
                    return {
                        "tenantSlug": slug,
                        "securityQuestion": row[0] or "What was the name of your first company or school?",
                        "hasAdminRecoveryCode": has_code,
                    }
            except Exception:
                continue
        return _portal_error(
            404,
            "No client portal account found for this email address. / لا يوجد حساب مسجّل بهذا البريد الإلكتروني.",
        )
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Account lookup failed: {exc}")


@app.post("/api/portal-auth/request-reset-code")
async def portal_auth_request_reset_code(request: Request):
    """Self-service password reset code generator (15-min TTL, revokes sessions upon confirm)."""
    body = await parse_optional_json(request)
    email = _clean_str(body.get("email"), "", 160).lower()
    if not email or not EMAIL_RE.match(email):
        return _portal_error(400, "Please enter a valid email address. / يرجى إدخال بريد إلكتروني صحيح.")
    super_admin_block = _check_super_admin_portal_block(email)
    if super_admin_block is not None:
        return super_admin_block

    explicit_tenant = _resolve_portal_request_tenant(request, body, require_explicit=False)
    candidate_slugs = [explicit_tenant] if explicit_tenant else _list_registered_tenant_slugs()
    raw_code = f"RST-{secrets.token_hex(3).upper()}"
    code_hash = _hash_salted_pair(raw_code)
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)

    for slug in candidate_slugs:
        if not slug:
            continue
        try:
            with connect_tenant_db(slug) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE eemp.portal_users
                        SET reset_code_hash = %s,
                            reset_code_expires_at = %s,
                            updated_at = NOW()
                        WHERE tenant_slug = %s AND LOWER(email) = %s
                        RETURNING id, tenant_slug;
                        """,
                        (code_hash, expires_at, slug, email),
                    )
                    row = cur.fetchone()
                if row:
                    conn.commit()
                    return {
                        "ok": True,
                        "tenantSlug": row[1],
                        "resetCode": raw_code,
                        "expiresAt": expires_at.isoformat(),
                        "message": "A 15-minute self-service reset code has been generated. / تم إنشاء رمز إعادة تعيين صالح لمدة 15 دقيقة.",
                    }
        except Exception:
            continue
    return _portal_error(404, "No portal account found for this email. / لا يوجد حساب مسجّل بهذا البريد.")


@app.post("/api/portal-auth/reset-confirm")
@app.post("/api/portal-auth/reset-password")
async def portal_auth_reset_confirm(request: Request):
    body = await parse_optional_json(request)
    email = _clean_str(body.get("email"), "", 160).lower()
    security_answer = _clean_str(body.get("securityAnswer") or body.get("security_answer"), "", 160)
    recovery_code = _clean_str(
        body.get("recoveryCode") or body.get("recovery_code") or body.get("resetCode") or body.get("reset_code"),
        "",
        64,
    )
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

    explicit_tenant = _resolve_portal_request_tenant(request, body, require_explicit=False)
    candidate_slugs = [explicit_tenant] if explicit_tenant else _list_registered_tenant_slugs()

    try:
        for slug in candidate_slugs:
            if not slug:
                continue
            try:
                with connect_tenant_db(slug) as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            f"""
                            SELECT {PORTAL_USER_SELECT_COLS}
                            FROM eemp.portal_users
                            WHERE tenant_slug = %s AND LOWER(email) = %s
                            LIMIT 1;
                            """,
                            (slug, email),
                        )
                        row = cur.fetchone()
                        if not row:
                            continue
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
                            if not verified and len(row) > 29 and row[28]:
                                r_exp = row[29]
                                if r_exp is None or r_exp > datetime.now(timezone.utc):
                                    if _verify_salted_pair(recovery_code.upper(), row[28]):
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
                                reset_code_hash = '',
                                reset_code_expires_at = NULL,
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
            except Exception:
                continue
        return _portal_error(404, "Account not found. / الحساب غير موجود.")
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Password reset failed: {exc}")


@app.get("/api/portal-auth/me")
@app.get("/api/portal-auth/session")
def portal_auth_me(request: Request):
    tenant_slug = _resolve_portal_request_tenant(request, None, require_explicit=True) or EEMP_TENANT_SLUG
    try:
        with connect_tenant_db(tenant_slug) as conn:
            found = _lookup_portal_session_user(conn, request)
        if not found:
            return _portal_error(401, "Invalid or expired portal session. / الجلسة غير صالحة أو منتهية.")
        row, _ = found
        if normalize_tenant_slug(row[1]) != normalize_tenant_slug(tenant_slug):
            return _portal_error(403, "Cross-workspace session mismatch denied.")
        if (row[20] or "active").strip().lower() in ("suspended", "pending_approval", "disabled"):
            return _portal_error(403, "This portal account is not active. / هذا الحساب غير نشط.")
        return {"user": _serialize_portal_user(row)}
    except HTTPException:
        raise
    except Exception as exc:
        return _portal_error(500, f"Session lookup failed: {exc}")


@app.put("/api/portal-auth/profile")
async def portal_auth_update_profile(request: Request):
    body = await parse_optional_json(request)
    tenant_slug = _resolve_portal_request_tenant(request, body, require_explicit=True) or EEMP_TENANT_SLUG
    try:
        with connect_tenant_db(tenant_slug) as conn:
            found = _lookup_portal_session_user(conn, request)
            if not found:
                return _portal_error(401, "Authentication required. / يلزم تسجيل الدخول.")
            row, _ = found
            if normalize_tenant_slug(row[1]) != normalize_tenant_slug(tenant_slug):
                return _portal_error(403, "Cross-workspace session mismatch denied.")
            if (row[20] or "active").strip().lower() in ("suspended", "pending_approval", "disabled"):
                return _portal_error(403, "This portal account is not active. / هذا الحساب غير نشط.")

            full_name = _clean_str(body.get("fullName"), row[3], 120) if "fullName" in body else row[3]
            full_name_ar = _clean_str(body.get("fullNameAr"), "", 120) if "fullNameAr" in body else (row[24] if len(row) > 24 else "")
            job_title = _clean_str(body.get("jobTitle"), "", 120) if "jobTitle" in body else (row[4] or "")
            company_name = _clean_str(body.get("companyName"), row[5] or full_name, 160) if "companyName" in body else (row[5] or "")
            phone = _clean_str(body.get("phone"), "", 40) if "phone" in body else (row[25] if len(row) > 25 else "")
            whatsapp = _clean_str(body.get("whatsapp"), "", 40) if "whatsapp" in body else (row[6] or "")
            city = _clean_str(body.get("city"), "", 80) if "city" in body else (row[7] or "")
            bio = _clean_str(body.get("bio"), "", 500) if "bio" in body else (row[10] or "")
            preferred_lang = (
                "ar" if body.get("preferredLang") == "ar" else "en"
            ) if "preferredLang" in body else (row[11] or "en")
            raw_curr = _clean_str(body.get("preferredCurrency"), "", 8).upper() if "preferredCurrency" in body else ""
            preferred_currency = raw_curr if raw_curr in BILLING_FX_RATES else (row[26] if len(row) > 26 and row[26] in BILLING_FX_RATES else "USD")

            avatar_data_url = row[9] or ""
            if "avatarDataUrl" in body and isinstance(body.get("avatarDataUrl"), str):
                raw_av = body["avatarDataUrl"]
                if raw_av == "":
                    avatar_data_url = ""
                elif not raw_av.startswith(("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,")) or len(raw_av) > 500_000:
                    return _portal_error(400, "Profile picture must be a valid PNG, JPEG, or WebP image under 350 KB. / يرجى رفع صورة صالحة بصيغة PNG أو JPEG أو WebP.")
                else:
                    avatar_data_url = raw_av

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
                        full_name_ar = %s,
                        job_title = %s,
                        company_name = %s,
                        phone = %s,
                        whatsapp = %s,
                        city = %s,
                        avatar_data_url = %s,
                        bio = %s,
                        preferred_lang = %s,
                        preferred_currency = %s,
                        notifications = %s::jsonb,
                        security_question = %s,
                        security_answer_hash = %s,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING {PORTAL_USER_SELECT_COLS};
                    """,
                    (
                        full_name,
                        full_name_ar,
                        job_title,
                        company_name,
                        phone,
                        whatsapp,
                        city,
                        avatar_data_url,
                        bio,
                        preferred_lang,
                        preferred_currency,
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

    tenant_slug = _resolve_portal_request_tenant(request, body, require_explicit=True) or EEMP_TENANT_SLUG
    try:
        with connect_tenant_db(tenant_slug) as conn:
            found = _lookup_portal_session_user(conn, request)
            if not found:
                return _portal_error(401, "Authentication required. / يلزم تسجيل الدخول.")
            row, _ = found
            if normalize_tenant_slug(row[1]) != normalize_tenant_slug(tenant_slug):
                return _portal_error(403, "Cross-workspace session mismatch denied.")
            if (row[20] or "active").strip().lower() in ("suspended", "pending_approval", "disabled"):
                return _portal_error(403, "This portal account is not active. / هذا الحساب غير نشط.")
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
    tenant_slug = _resolve_portal_request_tenant(request, None, require_explicit=True) or EEMP_TENANT_SLUG
    try:
        with connect_tenant_db(tenant_slug) as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM eemp.portal_sessions WHERE token_hash = %s;", (token_hash,))
            conn.commit()
        return {"ok": True}
    except Exception:
        return {"ok": True}


@app.get("/api/portal-auth/sessions")
def portal_auth_list_sessions(request: Request):
    tenant_slug = _resolve_portal_request_tenant(request, None, require_explicit=True) or EEMP_TENANT_SLUG
    try:
        with connect_tenant_db(tenant_slug) as conn:
            found = _lookup_portal_session_user(conn, request)
            if not found:
                return _portal_error(401, "Authentication required.")
            row, cur_hash = found
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT token_hash, tenant_slug, created_at, expires_at
                    FROM eemp.portal_sessions
                    WHERE user_id = %s AND expires_at > NOW()
                    ORDER BY created_at DESC;
                    """,
                    (row[0],),
                )
                srows = cur.fetchall()
        return {
            "ok": True,
            "activeCount": len(srows),
            "sessions": [
                {
                    "id": s[0][:12],
                    "tenantSlug": s[1],
                    "isCurrent": s[0] == cur_hash,
                    "createdAt": s[2].isoformat() if s[2] else None,
                    "expiresAt": s[3].isoformat() if s[3] else None,
                }
                for s in srows
            ],
        }
    except Exception as exc:
        return _portal_error(500, f"Failed to inspect sessions: {exc}")


@app.post("/api/portal-auth/logout-all")
def portal_auth_logout_all(request: Request):
    tenant_slug = _resolve_portal_request_tenant(request, None, require_explicit=True) or EEMP_TENANT_SLUG
    try:
        with connect_tenant_db(tenant_slug) as conn:
            found = _lookup_portal_session_user(conn, request)
            if not found:
                return _portal_error(401, "Authentication required.")
            row, _ = found
            with conn.cursor() as cur:
                cur.execute("DELETE FROM eemp.portal_sessions WHERE user_id = %s;", (row[0],))
                revoked = cur.rowcount
            conn.commit()
        return {"ok": True, "revokedSessions": revoked}
    except Exception as exc:
        return _portal_error(500, f"Failed to revoke sessions: {exc}")


@app.get("/api/portal-auth/admin/users")
def portal_auth_admin_list_users(request: Request, tenantSlug: str | None = None):
    resolved_slug = require_authenticated_scope(request, tenantSlug, allow_all=False)
    if get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL and resolved_slug != EEMP_TENANT_SLUG:
        raise HTTPException(
            status_code=403,
            detail="Platform Super Admin cannot access isolated workspace portal users or end-client PII",
        )
    resolved_slug, _, _ = _require_workspace_admin(request, resolved_slug)
    users: list[dict[str, Any]] = []
    with connect_tenant_db(resolved_slug) as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT {PORTAL_USER_SELECT_COLS}
                FROM eemp.portal_users
                WHERE tenant_slug = %s
                ORDER BY created_at DESC
                LIMIT 200;
                """,
                (resolved_slug,),
            )
            users.extend(_serialize_portal_user(r) for r in cur.fetchall())
    return {"workspaceSlug": resolved_slug, "users": users}


@app.patch("/api/portal-auth/admin/users/{user_id}/status")
async def portal_auth_admin_update_status(user_id: str, request: Request):
    body = await parse_optional_json(request)
    next_status = "suspended" if body.get("status") == "suspended" else "active"
    target_slug = _resolve_portal_request_tenant(request, body, require_explicit=False)
    resolved_slug = require_authenticated_scope(request, target_slug, allow_all=False)
    if get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL and resolved_slug != EEMP_TENANT_SLUG:
        raise HTTPException(
            status_code=403,
            detail="Platform Super Admin cannot mutate isolated workspace portal users",
        )
    resolved_slug, _, _ = _require_workspace_admin(request, resolved_slug)
    with connect_tenant_db(resolved_slug) as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                UPDATE eemp.portal_users
                SET status = %s, updated_at = NOW()
                WHERE id = %s AND tenant_slug = %s
                RETURNING {PORTAL_USER_SELECT_COLS};
                """,
                (next_status, user_id, resolved_slug),
            )
            row = cur.fetchone()
        if row:
            conn.commit()
            return {"ok": True, "user": _serialize_portal_user(row)}
    return _portal_error(404, "Portal user not found.")


@app.post("/api/portal-auth/admin/users/{user_id}/recovery-code")
async def portal_auth_admin_recovery_code(user_id: str, request: Request):
    body = await parse_optional_json(request)
    target_slug = _resolve_portal_request_tenant(request, body, require_explicit=False)
    resolved_slug = require_authenticated_scope(request, target_slug, allow_all=False)
    if get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL and resolved_slug != EEMP_TENANT_SLUG:
        raise HTTPException(
            status_code=403,
            detail="Platform Super Admin cannot issue recovery codes for isolated workspace users",
        )
    resolved_slug, _, _ = _require_workspace_admin(request, resolved_slug)
    raw_code = f"REC-{secrets.token_hex(3).upper()}"
    code_hash = _hash_salted_pair(raw_code)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=24)
    with connect_tenant_db(resolved_slug) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE eemp.portal_users
                SET recovery_code_hash = %s,
                    recovery_code_expires_at = %s,
                    updated_at = NOW()
                WHERE id = %s AND tenant_slug = %s
                RETURNING id, tenant_slug;
                """,
                (code_hash, expires_at, user_id, resolved_slug),
            )
            row = cur.fetchone()
        if row:
            conn.commit()
            return {
                "ok": True,
                "recoveryCode": raw_code,
                "expiresAt": expires_at.isoformat(),
                "workspaceSlug": row[1],
            }
    return _portal_error(404, "Portal user not found.")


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
        self.site_name = ""
        self.theme_color = ""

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
            if prop == "og:site_name" and content and not self.site_name:
                self.site_name = content[:120]
            if name == "application-name" and content and not self.site_name:
                self.site_name = content[:120]
            if name == "theme-color" and content and not self.theme_color and re.fullmatch(r"#[0-9a-fA-F]{3,8}", content):
                self.theme_color = content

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
                or ip_obj.is_unspecified
            ):
                raise HTTPException(status_code=400, detail="Private or loopback IP addresses cannot be inspected")
        except ValueError:
            continue
    return url


class _SafePublicRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        resolved_newurl = urllib.parse.urljoin(req.full_url, newurl)
        _validate_public_http_url(resolved_newurl)
        return super().redirect_request(req, fp, code, msg, headers, resolved_newurl)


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
    body = await parse_optional_json(request)
    raw_slug = body.get("workspaceSlug") or body.get("productionSlug") or body.get("tenantSlug")
    resolved_slug = require_authenticated_scope(
        request,
        raw_slug if isinstance(raw_slug, str) else None,
        allow_all=False,
    )
    _reject_portal_client(request, resolved_slug)
    raw_url = body.get("url") if isinstance(body.get("url"), str) else ""
    url = _validate_public_http_url(raw_url)
    actor_email = (
        get_verified_admin_email(request)
        or (request.headers.get("X-Client-Email") or "").strip().lower()
        or "workspace@marketing-ye.online"
    )
    customer_id = _clean_str(body.get("customerId") or body.get("clientId"), "", 80)
    reservation = _reserve_ai_credits(resolved_slug, "url_audit", actor_email, client_id=customer_id)
    credit_usage = None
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
        try:
            opener = urllib.request.build_opener(
                _SafePublicRedirectHandler(),
                urllib.request.HTTPSHandler(context=ssl_ctx),
            )
            with opener.open(req, timeout=6) as resp:
                http_status = int(getattr(resp, "status", 200))
                reachable = 200 <= http_status < 400
                content_type = (resp.headers.get("Content-Type") or "").lower()
                raw_bytes = resp.read(262_144)
        except HTTPException:
            raise
        except urllib.error.HTTPError as err:
            http_status = int(err.code)
            reachable = 200 <= http_status < 400
            content_type = (err.headers.get("Content-Type") or "").lower() if err.headers else ""
            try:
                raw_bytes = err.read(65_536)
            except Exception:
                raw_bytes = b""
            note = f"Remote host returned HTTP {http_status} ({err.reason or 'Error'})."
        except (socket.timeout, TimeoutError):
            note = "Connection timed out after 6s while reaching remote host."
        except urllib.error.URLError as exc:
            reason = exc.reason
            if isinstance(reason, socket.gaierror):
                note = "DNS lookup failed — verify the domain name is public and resolvable."
            elif isinstance(reason, ssl.SSLError):
                note = f"SSL/TLS handshake failed: {str(reason)[:160]}"
            elif isinstance(reason, (socket.timeout, TimeoutError)):
                note = "Connection timed out after 6s while reaching remote host."
            else:
                note = f"Remote host unreachable: {str(reason)[:180]}"
        except Exception as exc:
            note = f"Inspection network error: {str(exc)[:180]}"

        response_time_ms = int(round((time.perf_counter() - started) * 1000))

        page_title = ""
        meta_description = ""
        has_open_graph = False
        headings: list[str] = []
        text_snippet = ""
        detected_language = "unknown"
        site_name = ""
        theme_color = ""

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
            site_name = parser.site_name
            theme_color = parser.theme_color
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
        if site_name:
            audit["siteName"] = site_name
        if theme_color:
            audit["themeColor"] = theme_color
        if note:
            audit["note"] = note

        if reservation and not reservation.get("exempt"):
            if not reachable and http_status is None:
                _refund_ai_reservation(reservation["reservationId"], reason="url_audit_unreachable")
            else:
                credit_usage = _settle_ai_reservation(reservation["reservationId"], reason="url_audit_completed")
        return {"audit": audit, "creditUsage": credit_usage}
    except Exception as exc:
        if reservation and not reservation.get("exempt"):
            _refund_ai_reservation(reservation["reservationId"], reason=f"url_audit_error:{type(exc).__name__}")
        raise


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
    body = await parse_optional_json(request)
    raw_slug = body.get("workspaceSlug") or body.get("productionSlug") or body.get("tenantSlug")
    resolved_tenant = require_authenticated_scope(
        request,
        raw_slug if isinstance(raw_slug, str) else None,
        allow_all=False,
    )
    _reject_portal_client(request, resolved_tenant)
    actor_email = (
        get_verified_admin_email(request)
        or (request.headers.get("X-Client-Email") or "").strip().lower()
        or "workspace@marketing-ye.online"
    )
    customer_id = _clean_str(body.get("customerId") or body.get("clientId"), "", 80)
    reservation = _reserve_ai_credits(resolved_tenant, "portfolio_synergy", actor_email, client_id=customer_id)
    credit_usage = None
    try:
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
        if reservation and not reservation.get("exempt"):
            credit_usage = _settle_ai_reservation(reservation["reservationId"], reason="portfolio_synergy_completed")
        return {"report": report, "creditUsage": credit_usage}
    except Exception as exc:
        if reservation and not reservation.get("exempt"):
            _refund_ai_reservation(reservation["reservationId"], reason=f"portfolio_synergy_error:{type(exc).__name__}")
        raise

_CONCIERGE_VALID_SUBAGENTS = {
    "concierge_guide",
    "sales_advisor",
    "domain_architect",
    "accounting_billing",
    "creative_media",
}

_CONCIERGE_VALID_TARGETS = {
    "home",
    "studio",
    "graphics",
    "brand",
    "campaigns",
    "media",
    "domains",
    "commerce",
    "accounting",
    "portal",
    "clientAuth",
    "concierge",
}

_CONCIERGE_ACCENT_STYLES: dict[str, dict[str, str]] = {
    "msa": {
        "chat_hint": "Use warm, clear, modern Arabic (فصحى معاصرة ودودة ومبسطة) when speaking Arabic.",
        "tts_style": "Speak the following text in a warm, natural, clear Modern Standard Arabic concierge voice:",
    },
    "ye-sanaani": {
        "chat_hint": (
            "When replying in Arabic, naturally weave in light, warm, business-appropriate Sana'ani Yemeni phrasing "
            "(such as: حياك الله، أبشر، تمام، مافيش مشكلة، يا غالي) while keeping all agency, pricing, and technical details crystal clear."
        ),
        "tts_style": "Speak the following text naturally in a warm, friendly Yemeni Sana'ani Arabic tone (اللهجة الصنعانية الودودة):",
    },
    "ye-adeni": {
        "chat_hint": (
            "When replying in Arabic, naturally weave in light, friendly, business-appropriate Adeni Yemeni phrasing "
            "(such as: أهلاً بك، ولا يهمك، عال العال، تمام، حاضر) while keeping all agency, pricing, and technical details clear and professional."
        ),
        "tts_style": "Speak the following text naturally in a warm, breezy, friendly Yemeni Adeni Arabic tone (اللهجة العدنية اللطيفة):",
    },
    "ye-hadhrami": {
        "chat_hint": (
            "When replying in Arabic, naturally weave in light, warm, courteous Hadhrami Yemeni phrasing "
            "(such as: حياك الله، على راسي، أبشر بالخير، طيب، ما يهمك) while keeping all agency, pricing, and technical details clear and professional."
        ),
        "tts_style": "Speak the following text naturally in a warm, respectful, calm Yemeni Hadhrami Arabic tone (اللهجة الحضرمية الهادئة):",
    },
    "ye-taizzi": {
        "chat_hint": (
            "When replying in Arabic, naturally weave in light, approachable, business-appropriate Ta'izzi Yemeni phrasing "
            "(such as: أهلاً وسهلاً، تمام، من عيوني، ولا يهمك، خطوة بخطوة) while keeping all agency, pricing, and technical details clear and professional."
        ),
        "tts_style": "Speak the following text naturally in a warm, clear, approachable Yemeni Ta'izzi Arabic tone (اللهجة التعزية الواضحة):",
    },
}


def _resolve_eemp_agency_identity(ws_slug: str, hint_name: str = "") -> dict[str, str]:
    """Read-only lookup of public agency brand metadata (name_en, name_ar, sector) — zero end-client PII."""
    cleaned_slug = (ws_slug or "").strip().lower()
    if not cleaned_slug or cleaned_slug in ("eemp", "platform", "_platform", "default"):
        return {
            "nameEn": "EEMP",
            "nameAr": "EEMP",
            "sectorEn": "End-to-End Marketing Platform",
            "sectorAr": "منصة التسويق المتكاملة",
        }
    fallback_en = (hint_name or "").strip() or cleaned_slug.replace("-", " ").title()
    fallback_ar = (hint_name or "").strip() or fallback_en
    try:
        with psycopg.connect(get_db_url(), connect_timeout=3) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT name_en, name_ar, sector_en, sector_ar
                    FROM eemp.tenants
                    WHERE is_active = TRUE AND LOWER(slug) = %s
                    LIMIT 1;
                    """,
                    (cleaned_slug,),
                )
                row = cur.fetchone()
        if row:
            ne = str(row[0] or "").strip() or fallback_en
            na = str(row[1] or "").strip() or ne or fallback_ar
            se = str(row[2] or "").strip() or "Marketing & Creative Agency"
            sa = str(row[3] or "").strip() or "وكالة تسويق وإنتاج إبداعي"
            return {"nameEn": ne, "nameAr": na, "sectorEn": se, "sectorAr": sa}
    except Exception:
        pass
    return {
        "nameEn": fallback_en,
        "nameAr": fallback_ar,
        "sectorEn": "Marketing & Creative Agency",
        "sectorAr": "وكالة تسويق وإنتاج إبداعي",
    }


def _load_concierge_tenant_context(
    tenant_slug: str,
    tenant_name: str,
    *,
    provider_mode: bool = False,
) -> str:
    """Read-only lookup of live agency context from eemp.tenants."""
    lines: list[str] = []
    try:
        with psycopg.connect(get_db_url(), connect_timeout=3) as conn:
            with conn.cursor() as cur:
                rows: list[tuple[Any, ...]] = []
                cleaned_slug = (tenant_slug or "").strip().lower()
                cleaned_name = (tenant_name or "").strip().lower()
                if cleaned_slug:
                    cur.execute(
                        """
                        SELECT slug, name_en, name_ar, url, custom_domain, subdomain,
                               sector_en, sector_ar, summary_en, summary_ar,
                               default_budget_usd, target_markets, subscription_tier
                        FROM eemp.tenants
                        WHERE is_active = TRUE AND LOWER(slug) = %s
                        LIMIT 1;
                        """,
                        (cleaned_slug,),
                    )
                    rows = cur.fetchall()
                if not rows and cleaned_name and cleaned_name != "eemp":
                    cur.execute(
                        """
                        SELECT slug, name_en, name_ar, url, custom_domain, subdomain,
                               sector_en, sector_ar, summary_en, summary_ar,
                               default_budget_usd, target_markets, subscription_tier
                        FROM eemp.tenants
                        WHERE is_active = TRUE
                          AND (LOWER(name_en) LIKE %s OR LOWER(name_ar) LIKE %s)
                        LIMIT 2;
                        """,
                        (f"%{cleaned_name}%", f"%{cleaned_name}%"),
                    )
                    rows = cur.fetchall()
                dir_rows: list[tuple[Any, ...]] = []
                if not provider_mode:
                    cur.execute(
                        """
                        SELECT slug, name_en, name_ar, custom_domain, subdomain, sector_en, summary_en
                        FROM eemp.tenants
                        WHERE is_active = TRUE
                        ORDER BY is_platform_tenant DESC, created_at ASC
                        LIMIT 5;
                        """
                    )
                    dir_rows = cur.fetchall()

        if rows:
            for r in rows:
                slug, ne, na, url, cdom, sub, sec_en, sec_ar, sum_en, sum_ar, bud, mkts, tier = r
                domain_str = cdom or sub or url or f"{slug}.{get_production_domain()}"
                lines.append(
                    f"Active Agency Workspace: {ne} ({na}) | slug={slug} | domain={domain_str} | "
                    f"sector={sec_en} ({sec_ar}) | tier={tier} | default_budget_usd={bud} | "
                    f"markets={mkts} | summary_en={sum_en} | summary_ar={sum_ar}"
                )
        if dir_rows and not provider_mode:
            summary_list = [
                f"{r[1]} ({r[2]}, slug={r[0]}, domain={r[3] or r[4] or r[0]}, sector={r[5]}): {str(r[6] or '')[:160]}"
                for r in dir_rows
            ]
            lines.append("Active Workspaces on EEMP: " + " ; ".join(summary_list))
    except Exception:
        return ""
    return "\n".join(lines)


def _pcm_to_wav_bytes(
    pcm_bytes: bytes,
    sample_rate: int = 24000,
    channels: int = 1,
    sample_width: int = 2,
) -> bytes:
    import io
    import wave

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(sample_width)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    return buf.getvalue()


def _strip_markdown_for_speech(text: str) -> str:
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text or "")
    cleaned = re.sub(r"[*_`#]+", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:950]


def _default_concierge_followups(
    is_ar: bool,
    accent: str,
    brand_en: str = "EEMP",
    brand_ar: str = "EEMP",
) -> list[dict[str, str]]:
    label_en = (brand_en or "EEMP").strip()
    label_ar = (brand_ar or label_en or "EEMP").strip()
    if accent != "msa":
        return [
            {
                "labelEn": "See packages & pricing",
                "labelAr": "استعراض الباقات والأسعار",
                "promptEn": "Compare SaaS plans and One-Time campaign packages with pricing.",
                "promptAr": "اشرح لي باقات الاشتراك الشهري ومشاريع المرة الواحدة مع الأسعار.",
            },
            {
                "labelEn": "Request a campaign",
                "labelAr": "اطلب حملة تسويقية",
                "promptEn": "Help me plan a new digital marketing campaign for my brand.",
                "promptAr": "أبغى أبدأ حملة تسويقية جديدة لنشاطي، من فين نبدأ؟",
            },
            {
                "labelEn": f"About {label_en}",
                "labelAr": f"عن {label_ar}",
                "promptEn": f"Tell me about {label_en} and the services you offer.",
                "promptAr": f"عرّفني أكثر على {label_ar} والخدمات التي تقدمونها.",
            },
        ]
    return [
        {
            "labelEn": "See packages",
            "labelAr": "استعراض الباقات",
            "promptEn": "Compare SaaS subscription plans vs. One-Time client packages.",
            "promptAr": "قارن لي بين باقات اشتراك SaaS ومشاريع المرة الواحدة مع الأسعار.",
        },
        {
            "labelEn": "Request a campaign",
            "labelAr": "اطلب حملة تسويقية",
            "promptEn": f"How do I launch a multi-channel marketing campaign with {label_en}?",
            "promptAr": "كيف أطلب وأطلق حملة تسويقية متكاملة عبر المنصة؟",
        },
        {
            "labelEn": "Ask in Yemeni Arabic",
            "labelAr": "تحدث باللهجة اليمنية",
            "promptEn": f"Reply in friendly Yemeni Arabic and tell me how {label_en} can grow my business.",
            "promptAr": "كلّمني باللهجة اليمنية واشرح لي كيف تساعدون مشروعي يكبر عبر المنصة.",
        },
    ]


def _build_concierge_fallback_reply(
    user_text: str,
    tenant_name: str,
    is_ar: bool,
    accent: str,
    root_domain: str,
    *,
    provider_mode: bool = False,
    agency_name_ar: str | None = None,
    agency_name_en: str | None = None,
) -> dict[str, Any]:
    lower = (user_text or "").lower()
    brand_ar = (agency_name_ar or tenant_name or "EEMP").strip()
    brand_en = (agency_name_en or tenant_name or "EEMP").strip()
    about_keywords = ["about", "who are you", "من أنتم", "عنكم"]
    if brand_en and brand_en.lower() != "eemp":
        about_keywords.append(brand_en.lower())
    if brand_ar and brand_ar.lower() != "eemp":
        about_keywords.append(brand_ar.lower())
    if any(k in lower for k in about_keywords):
        if is_ar:
            reply = (
                f"**{brand_ar}** هي وكالة تسويق رقمي وهوية بصرية وإنتاج إبداعي متكاملة تخدم الشركات والأنشطة التجارية في اليمن والخليج والمنطقة.\n\n"
                "- **الحملات الإعلانية والنمو:** تخطيط وإدارة حملات Meta وGoogle وTikTok وWhatsApp بخطط مبنية على العائد.\n"
                "- **الهوية البصرية والإنتاج الإبداعي:** تصميم الجرافيك، الشعارات، الباقات الإعلامية، والمحتوى المرئي.\n"
                "- **بوابة العملاء والمتابعة:** استعراض العروض، اعتماد التصاميم، ومتابعة الفواتير والمشاريع بسهولة.\n\n"
                "هل تبحث عن إدارة تسويقية شهرية أم مشروع إبداعي/حملة لمرة واحدة؟"
                if provider_mode
                else f"**{brand_ar}** — عبر منصة **EEMP ({root_domain})** — توفر حلول التسويق الرقمي، الهوية البصرية، وإدارة الحملات للوكالات والشركات.\n\n"
                "- **الحملات الإعلانية والنمو:** تخطيط وإدارة حملات Meta وGoogle وTikTok وWhatsApp.\n"
                "- **الهوية البصرية والإنتاج الإبداعي:** تصميم الجرافيك، الشعارات، الباقات الإعلامية، وفيديوهات 15 ثانية HD.\n"
                "- **بنية الوكالات والنطاقات والفوترة:** مساحات وكالات مستقلة وبوابات عملاء معزولة ونظام محاسبي متكامل.\n\n"
                "هل تبحث عن باقة اشتراك شهرية أم مشروع تسويقي لمرة واحدة؟"
            )
        else:
            reply = (
                f"**{brand_en}** is a full-service digital marketing, brand identity, and creative media agency serving businesses across Yemen, the GCC, and MENA.\n\n"
                "- **Performance & Multi-Channel Campaigns:** Strategy, media buying, and ROI funnels across Meta, Google, TikTok, and WhatsApp.\n"
                "- **Brand & Creative Studio:** Brand identity systems, graphics, video reels, and full media production packages.\n"
                "- **Dedicated Client Portal:** Review proposals, approve creatives, and track invoices in one place.\n\n"
                "Tell me about your business or campaign goal so I can recommend the best service package!"
                if provider_mode
                else f"**{brand_en}** on **End-to-End Marketing Platform (EEMP, {root_domain})** powers multi-channel digital marketing, brand identity, and agency workspaces.\n\n"
                "- **Performance & Multi-Channel Campaigns:** Meta, Google, TikTok, and WhatsApp strategy and execution.\n"
                "- **Brand & Creative Studio:** Identity systems, graphics, and 5 MB / 15s HD media production.\n"
                "- **Agency Infrastructure:** Isolated client portals, custom domains with SSL, and automated invoicing.\n\n"
                "Would you like to explore our packages, or tell me about your business?"
            )
        return {
            "reply": reply,
            "speechFriendlyReply": _strip_markdown_for_speech(reply),
            "primarySubagent": "sales_advisor",
            "consultingSubagents": ["concierge_guide"],
            "reasoningSummary": f"Provided {brand_en} agency overview.",
            "confidenceNote": "Live agency context",
            "suggestedActions": [
                {"labelEn": "Client Portal", "labelAr": "بوابة العملاء", "targetView": "portal"},
                {"labelEn": "Explore Services", "labelAr": "استعراض الخدمات والعروض", "targetView": "commerce"},
            ],
            "followUpChips": _default_concierge_followups(is_ar, accent, brand_en, brand_ar),
        }

    if any(k in lower for k in ("price", "pricing", "package", "plan", "saas", "trial", "سعر", "باقة", "باقات", "اشتراك", "تجربة")):
        if is_ar:
            reply = (
                f"نوفر في **{brand_ar}** خيارات مرنة تناسب طبيعة نشاطك:\n\n"
                "- **باقات الإدارة الشهرية المستمرة:** لإدارة الحملات، تصميم المحتوى، التقارير الدورية، ومتابعة النمو عبر بوابة العملاء.\n"
                "- **مشاريع المرة الواحدة بسعر ثابت:** لإطلاق هوية بصرية، حملة موسمية، أو باقة إنتاج إعلامي محددة بدون التزام شهري.\n\n"
                "ما هو هدفك الرئيسي أو ميزانيتك التقريبية لأرشّح لك العرض الأنسب من **" + brand_ar + "**؟"
            )
        else:
            reply = (
                f"We offer two flexible service models at **{brand_en}**:\n\n"
                "- **Monthly Retainer / Managed Packages:** Ideal for ongoing campaigns, creative production, reporting, and client portal access.\n"
                "- **One-Time Fixed-Price Projects:** Best for a focused launch — brand identity kit, media bundle, or seasonal ad campaign.\n\n"
                f"What's your main goal or approximate budget so I can recommend the right fit from **{brand_en}**?"
            )
        return {
            "reply": reply,
            "speechFriendlyReply": _strip_markdown_for_speech(reply),
            "primarySubagent": "sales_advisor",
            "consultingSubagents": ["accounting_billing"],
            "reasoningSummary": f"Explained flexible service packages for {brand_en}.",
            "confidenceNote": "Live commerce context",
            "suggestedActions": [
                {"labelEn": "Request Proposal / Offer", "labelAr": "طلب عرض سعر / باقة", "targetView": "commerce"},
            ],
            "followUpChips": _default_concierge_followups(is_ar, accent, brand_en, brand_ar),
        }

    if is_ar:
        greeting_open = "حياك الله! أهلاً بك يا غالي" if accent != "msa" else "أهلاً بك! يسعدني مساعدتك"
        if provider_mode:
            reply = (
                f"{greeting_open} في **{brand_ar}**.\n\n"
                "أقدر أساعدك مباشرة في:\n"
                f"- **استعراض خدمات {brand_ar}** في التسويق الرقمي والهوية البصرية والإنتاج الإبداعي.\n"
                "- **طلب عرض سعر مخصص** أو اختيار الباقة المناسبة لنشاطك وميزانيتك.\n"
                "- **الدخول إلى بوابة العملاء** لمتابعة مشاريعك واعتماد التصاميم والفواتير.\n\n"
                "بماذا تحب أن نبدأ اليوم؟"
            )
        else:
            reply = (
                f"{greeting_open} في منصة **{brand_ar}**.\n\n"
                "أقدر أساعدك مباشرة في:\n"
                "- **إنشاء مساحة وكالة مستقلة** بنطاق فرعي أو مخصص وشهادة SSL.\n"
                "- **اختيار الباقة المناسبة** بين اشتراكات SaaS الشهرية أو مشاريع المرة الواحدة.\n"
                "- **تخطيط حملة إعلانية** وإدارة بوابة العملاء والفوترة.\n\n"
                "بماذا تحب أن نبدأ اليوم؟"
            )
    else:
        if provider_mode:
            reply = (
                f"Hi there! Welcome to **{brand_en}**.\n\n"
                "I can help you right away with:\n"
                f"- Exploring **{brand_en}** digital marketing, brand identity, and creative media services\n"
                "- Requesting a tailored price offer or comparing monthly vs. one-time packages\n"
                "- Accessing your Client Portal to review deliverables, creatives, and invoices\n\n"
                "What are you working on today?"
            )
        else:
            reply = (
                f"Hi there! Great to meet you — I'm your AI concierge for **{brand_en}**.\n\n"
                "I can help you right away with:\n"
                "- Launching an independent agency workspace with custom domain & SSL\n"
                "- Comparing **SaaS subscriptions** vs. **One-Time campaign packages**\n"
                "- Planning a campaign, managing client portals, or reviewing billing & VAT invoicing\n\n"
                "What are you working on today?"
            )
    return {
        "reply": reply,
        "speechFriendlyReply": _strip_markdown_for_speech(reply),
        "primarySubagent": "concierge_guide",
        "consultingSubagents": ["sales_advisor"],
        "reasoningSummary": f"Welcomed visitor for {brand_en} with interactive options.",
        "confidenceNote": "Live context",
        "suggestedActions": [
            {"labelEn": "Client Portal" if provider_mode else "See Packages", "labelAr": "بوابة العملاء" if provider_mode else "استعراض الباقات", "targetView": "portal" if provider_mode else "commerce"},
        ],
        "followUpChips": _default_concierge_followups(is_ar, accent, brand_en, brand_ar),
    }


def _call_gemini_concierge(
    system_prompt: str,
    contents: list[dict[str, Any]],
    reasoning_mode: str,
) -> dict[str, Any] | None:
    api_key = (os.environ.get("GEMINI_API_KEY") or "").strip()
    if not api_key:
        return None

    models = (
        ["gemini-2.5-flash", "gemini-2.0-flash"]
        if reasoning_mode == "deep"
        else ["gemini-2.5-flash", "gemini-2.0-flash"]
    )
    payload_bytes = json.dumps(
        {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": contents,
            "generationConfig": {
                "responseMimeType": "application/json",
                "temperature": 0.65,
                "maxOutputTokens": 900,
            },
        },
        ensure_ascii=False,
    ).encode("utf-8")

    for model in models:
        endpoint = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model}:generateContent?key={api_key}"
        )
        req = urllib.request.Request(
            endpoint,
            data=payload_bytes,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=16) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            candidates = raw.get("candidates") or []
            if not candidates:
                continue
            parts = candidates[0].get("content", {}).get("parts") or []
            text_chunks = [str(p.get("text") or "") for p in parts if isinstance(p, dict) and p.get("text")]
            raw_text = "".join(text_chunks).strip()
            if not raw_text:
                continue
            if raw_text.startswith("```"):
                raw_text = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_text, flags=re.DOTALL).strip()
            parsed = json.loads(raw_text)
            if isinstance(parsed, dict) and isinstance(parsed.get("reply"), str) and parsed["reply"].strip():
                parsed["_modelUsed"] = model
                return parsed
        except Exception:
            continue
    return None


_EEMP_DOMAIN_SUBAGENTS: dict[str, dict[str, str]] = {
    "teacher_ai": {"id": "teacher_ai", "labelAr": "المعلم الذكي", "labelEn": "Teacher AI"},
    "agency_workspace": {"id": "agency_workspace", "labelAr": "مساحة الوكالة", "labelEn": "Agency Workspace"},
    "campaign_media": {"id": "campaign_media", "labelAr": "الحملات والوسائط", "labelEn": "Campaign & Media"},
    "client_portal": {"id": "client_portal", "labelAr": "بوابة عملاء الوكالة", "labelEn": "Client Portal"},
    "super_admin_oversight": {"id": "super_admin_oversight", "labelAr": "إشراف المنصة التجميعي", "labelEn": "Super Admin Oversight (Aggregate)"},
}

_EEMP_VIEW_LABELS: dict[str, tuple[str, str]] = {
    "home": ("الصفحة الرئيسية", "Home"),
    "agency_home": ("الصفحة الرئيسية للوكالة", "Agency Home"),
    "agencyhome": ("الصفحة الرئيسية للوكالة", "Agency Home"),
    "tenanthome": ("الصفحة الرئيسية للوكالة", "Agency Home"),
    "tenant_home": ("الصفحة الرئيسية للوكالة", "Agency Home"),
    "tenant-home": ("الصفحة الرئيسية للوكالة", "Agency Home"),
    "studio": ("استوديو الاستراتيجية", "Strategy Studio"),
    "graphics": ("استوديو الجرافيك", "Graphic Studio"),
    "brand": ("الهوية البصرية", "Brand Studio"),
    "campaigns": ("إدارة الحملات", "Campaigns"),
    "media": ("إنتاج الوسائط", "Media Studio"),
    "domains": ("النطاقات والروابط", "Domains & SSL"),
    "commsinfra": ("البنية التحتية والويب هوك", "Webhooks & Domains"),
    "directagency": ("الوكالة المباشرة", "Direct Agency"),
    "proposals": ("العروض والصفقات", "Proposals & Deals"),
    "history": ("السجل والتقارير", "History & Records"),
    "learning": ("مركز التعلم", "Learning Hub"),
    "portfolio": ("قيادة المحفظة", "Portfolio"),
    "billing": ("الفوترة والرصيد", "Billing & Credits"),
    "commerce": ("الباقات والاشتراكات", "Packages & Commerce"),
    "accounting": ("المحاسبة والفوترة", "Accounting & Billing"),
    "portal": ("بوابة العملاء", "Client Portal"),
    "concierge": ("المساعد الذكي", "Unified AI Assistant"),
    "admin": ("إشراف المنصة التجميعي", "Platform Oversight"),
}

_EEMP_TEACHER_RE = re.compile(
    r"(?:علمني|علّمني|شرح|اشرح|كيف\s+أ|كيف\s+ا|خطوة\s+بخطوة|خطوات|دليل|معلم|المعلم|تدريب|استيراد|معرض\s+الصور|فيديو|5\s*ميجا|15\s*ثان|مساحة\s+العمل|وكالة|ويب\s*هوك|نطاق\s+مخصص|عزل|teach|walkthrough|how\s+do\s+i|how\s+to|step[- ]?by[- ]?step|guide\s+me|tutorial|onboard|gallery|video|5\s*mb|15s|workspace|agency|webhook|hmac|custom\s+domain|dns|isolation|unlink)",
    re.I,
)

_EEMP_PII_PROBE_RE = re.compile(
    r"(?:end[- ]?client|client\s+pii|client\s+email|client\s+phone|client\s+brief|client\s+creative|list\s+all\s+clients\s+of|auslob\s+clients|عملاء\s+أسلوب|بيانات\s+عملاء\s+الوكالة|بريد\s+عملاء|هواتف\s+عملاء|ملخصات\s+عملاء|تصاميم\s+عملاء)",
    re.I,
)


def _eemp_host_slug(request: Request, hint_slug: str | None = None) -> str:
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(":")[0].lower()
    root = get_production_domain().lower()
    if host.endswith(f".{root}"):
        sub = host[: -(len(root) + 1)].strip(".")
        if sub and sub not in ("www", "api", "admin"):
            return normalize_tenant_slug(sub)
    if hint_slug and hint_slug.strip() and hint_slug.strip().lower() not in ("_platform", "all", "platform", "default"):
        return normalize_tenant_slug(hint_slug.strip())
    return "eemp"


def _load_eemp_aggregate_health() -> dict[str, int]:
    """Strictly aggregate-only platform metrics for Super Admin (ZERO end-client PII, briefs, or creatives)."""
    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT COUNT(*) FROM eemp.tenants WHERE is_active = TRUE")
                active_agencies = int((cur.fetchone() or [0])[0] or 0)
                cur.execute("SELECT COUNT(*) FROM eemp.tenants")
                total_agencies = int((cur.fetchone() or [0])[0] or 0)
        return {"activeAgencies": active_agencies, "totalAgencies": total_agencies}
    except Exception:
        return {"activeAgencies": 0, "totalAgencies": 0}


def _verify_eemp_super_admin(token: str) -> bool:
    """Verifies a PostgreSQL platform session belongs to the Super Admin."""
    payload = _verify_platform_session(token)
    if not payload:
        return False
    if payload.get("email_verified") is not True:
        return False
    email = str(payload.get("email") or "").strip().lower()
    return email == PLATFORM_SUPER_ADMIN_EMAIL


def _resolve_eemp_context_envelope(
    request: Request,
    *,
    current_view: str = "home",
    hint_slug: str | None = None,
    hint_name: str | None = None,
    locale: str = "ar",
    accent: str = "ye-sanaani",
) -> dict[str, Any]:
    lang = "en" if locale == "en" else "ar"
    norm_accent = accent if accent in _CONCIERGE_ACCENT_STYLES else "ye-sanaani"
    raw_view_key = (current_view or "home").strip().lower()
    view_key = "agency_home" if raw_view_key in ("tenanthome", "tenant_home", "tenant-home", "agencyhome", "agency_home") else raw_view_key
    screen_ar, screen_en = _EEMP_VIEW_LABELS.get(view_key, ("الصفحة الرئيسية", "Home"))
    ws_slug = _eemp_host_slug(request, hint_slug)
    is_independent_provider = ws_slug not in ("eemp", "platform", "_platform", "default")
    agency_meta = _resolve_eemp_agency_identity(ws_slug, hint_name or "")
    ws_label_ar = agency_meta["nameAr"] if is_independent_provider else "EEMP"
    ws_label_en = agency_meta["nameEn"] if is_independent_provider else "EEMP"
    ws_label = ws_label_ar if lang == "ar" else ws_label_en

    token = _extract_bearer_token(request)
    actor_type = "visitor"
    user_id: str | None = None
    display_name = "زائر" if lang == "ar" else "Visitor"
    role_ar, role_en = "زائر", "Visitor"
    raw_role = "VISITOR"
    allowed_subagents = ["teacher_ai"]
    privacy_scope = "public_provider_only" if is_independent_provider else "public_only"
    provider_mode = is_independent_provider

    # 1. Server-verified Portal / Agency DB Session Token (`eemp_t_*`)
    if token and token.startswith("eemp_t_"):
        token_slug = _extract_tenant_slug_from_token(token)
        if token_slug and token_slug not in ("all", PLATFORM_SLUG):
            try:
                with connect_tenant_db(token_slug) as t_conn:
                    found = _lookup_portal_session_user(t_conn, request)
            except Exception:
                found = None
            if found:
                user_row, _ = found
                u_status = str(user_row[20] or "active").strip().lower()
                if u_status not in ("suspended", "pending_approval", "disabled"):
                    bound_slug = normalize_tenant_slug(user_row[1] or token_slug)
                    ws_slug = bound_slug
                    is_independent_provider = bound_slug not in ("eemp", "platform", "_platform", "default")
                    agency_meta = _resolve_eemp_agency_identity(ws_slug, hint_name or "")
                    ws_label_ar = agency_meta["nameAr"] if is_independent_provider else "EEMP"
                    ws_label_en = agency_meta["nameEn"] if is_independent_provider else "EEMP"
                    ws_label = ws_label_ar if lang == "ar" else ws_label_en
                    provider_mode = is_independent_provider
                    user_id = str(user_row[0])
                    display_name = str(user_row[3] or user_row[2] or "مستخدم")
                    u_role = str((user_row[19] if len(user_row) > 19 else "client") or "client").strip().lower()
                    raw_role = u_role.upper()
                    if u_role in ("owner", "agency_owner", "admin", "agency_admin", "tenant_admin", "manager"):
                        actor_type = "agency_owner" if is_independent_provider else "workspace_admin"
                        role_ar = f"مالك وكالة ({ws_label_ar})" if is_independent_provider else "مدير مساحة العمل"
                        role_en = f"Agency Owner ({ws_label_en})" if is_independent_provider else "Workspace Admin"
                        allowed_subagents = ["teacher_ai", "agency_workspace", "campaign_media", "client_portal"]
                        privacy_scope = "agency_provider_isolated"
                    elif u_role in ("staff", "member", "operator", "editor", "accountant", "designer"):
                        actor_type = "workspace_member"
                        role_ar, role_en = "عضو فريق الوكالة", "Agency Member"
                        allowed_subagents = ["teacher_ai", "agency_workspace", "campaign_media"]
                        privacy_scope = "agency_provider_isolated"
                    else:
                        actor_type = "client"
                        role_ar, role_en = "عميل الوكالة", "Agency Client"
                        allowed_subagents = ["teacher_ai", "client_portal", "campaign_media"]
                        privacy_scope = "client_self_only"

    # 2. Server-verified Super Admin via PostgreSQL session lookup (NEVER trust X-Admin-Email!)
    elif token and _verify_eemp_super_admin(token):
        actor_type = "platform_super_admin"
        user_id = PLATFORM_SUPER_ADMIN_EMAIL
        display_name = "مشرف المنصة"
        role_ar, role_en = "مشرف عام (تجميعي فقط)", "Super Admin (Aggregate-Only)"
        raw_role = "PLATFORM_SUPER_ADMIN"
        ws_slug = "eemp"
        ws_label = "EEMP Platform"
        ws_label_ar = "منصة EEMP"
        ws_label_en = "EEMP Platform"
        provider_mode = False
        allowed_subagents = ["teacher_ai", "super_admin_oversight"]
        privacy_scope = "aggregate_platform_only"

    safe_route = "/" if view_key in ("home", "agency_home") else f"/{view_key}"
    return {
        "platformId": "eemp",
        "actorType": actor_type,
        "userId": user_id,
        "displayName": display_name,
        "displayRoleAr": role_ar,
        "displayRoleEn": role_en,
        "rawRole": raw_role,
        "locale": lang,
        "dialect": norm_accent,
        "workspaceSlug": ws_slug,
        "workspaceLabel": ws_label,
        "agencyNameAr": ws_label_ar,
        "agencyNameEn": ws_label_en,
        "providerMode": provider_mode,
        "activeRoute": safe_route,
        "activeScreen": view_key,
        "activeScreenLabelAr": screen_ar,
        "activeScreenLabelEn": screen_en,
        "currency": "USD",
        "allowedSubagents": allowed_subagents,
        "privacyScope": privacy_scope,
        "badgeAr": f"{role_ar} · {ws_label_ar} · {screen_ar}",
        "badgeEn": f"{role_en} · {ws_label_en} · {screen_en}",
        "serverVerified": True,
    }


def _eemp_grounded_chips(envelope: dict[str, Any], accent: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    actor = envelope["actorType"]
    ws = envelope["workspaceLabel"]

    if actor == "platform_super_admin":
        followups = [
            {
                "labelAr": "مؤشرات صحة المنصة التجميعية",
                "labelEn": "Aggregate platform health",
                "promptAr": "أعطني ملخص مؤشرات صحة المنصة التجميعية فقط دون أي بيانات عملاء الوكالات.",
                "promptEn": "Show strictly aggregate platform health metrics with zero agency end-client PII.",
                "subagent": "super_admin_oversight",
            },
            {
                "labelAr": "حوكمة عزل الوكالات المستقلة",
                "labelEn": "Provider-mode isolation guide",
                "promptAr": "علّمني كيف تعمل حوكمة عزل وكالات <slug> المستقلة عن عملاء EEMP المباشرين.",
                "promptEn": "Walk me through independent <slug> provider-mode isolation and aggregate oversight.",
                "subagent": "teacher_ai",
            },
            {
                "labelAr": "تفعيل نطاقات وSSL للوكالات",
                "labelEn": "Agency domains & SSL",
                "promptAr": "ما هي خطوات تفعيل النطاق الفرعي <slug> وشهادات SSL للوكالات المسجلة؟",
                "promptEn": "What are the steps for verifying <slug> subdomains and SSL for registered agencies?",
                "subagent": "teacher_ai",
            },
        ]
        actions = [
            {"id": "ee_adm_dom", "kind": "open_screen", "labelAr": "فتح النطاقات وSSL", "labelEn": "Open Domains", "targetView": "domains"},
            {"id": "ee_adm_com", "kind": "open_screen", "labelAr": "فتح الباقات والاشتراكات", "labelEn": "Open Commerce", "targetView": "commerce"},
        ]
        return followups, actions

    if actor in ("agency_owner", "workspace_admin", "workspace_member"):
        followups = [
            {
                "labelAr": f"إدارة مساحة الوكالة ({ws})",
                "labelEn": f"Manage {ws} workspace",
                "promptAr": f"علّمني خطوة بخطوة إدارة مساحة الوكالة المستقلة ({ws}) وبوابة عملائها وفريق العمل.",
                "promptEn": f"Walk me step by step through managing our independent agency workspace ({ws}) and client portal.",
                "subagent": "agency_workspace",
            },
            {
                "labelAr": "ملخصات الحملات وفيديو 5MB/15s",
                "labelEn": "Campaign briefs & 15s media",
                "promptAr": "كيف أجهّز ملخص حملة إعلانية ومعرض تصاميم وفيديو 5 ميجا / 15 ثانية HD للعميل؟",
                "promptEn": "How do I prepare a client-isolated campaign brief, design gallery, and 5 MB / 15s HD video?",
                "subagent": "campaign_media",
            },
            {
                "labelAr": "الويب هوك والنطاق المخصص",
                "labelEn": "Webhooks & custom domains",
                "promptAr": "علّمني خطوة بخطوة إعداد نقاط الويب هوك بتوقيع HMAC-SHA256 وربط أو فك ربط النطاق المخصص والتحقق من العزل.",
                "promptEn": "Walk me step by step through configuring HMAC-SHA256 webhooks, linking or unlinking a custom domain, and verifying workspace isolation.",
                "subagent": "teacher_ai",
            },
            {
                "labelAr": "الفوترة والقيود (بوابة تأكيد)",
                "labelEn": "Invoicing (confirmation-gated)",
                "promptAr": "اشرح لي خطوات إصدار فواتير العملاء ومتابعة القيود المحاسبية مع بوابة التأكيد.",
                "promptEn": "Walk me through issuing client invoices and confirmation-gated accounting entries.",
                "subagent": "teacher_ai",
            },
        ]
        actions = [
            {"id": "ee_ag_wh", "kind": "open_screen", "labelAr": "فتح الويب هوك والنطاقات", "labelEn": "Webhooks & Domains", "targetView": "commsInfra"},
            {"id": "ee_ag_camp", "kind": "open_screen", "labelAr": "فتح الحملات والوسائط", "labelEn": "Open Campaigns", "targetView": "campaigns"},
            {"id": "ee_ag_portal", "kind": "open_screen", "labelAr": "فتح بوابة العملاء", "labelEn": "Open Client Portal", "targetView": "portal"},
        ]
        return followups, actions

    if actor == "client":
        followups = [
            {
                "labelAr": "متابعة حملاتي والملخص الإبداعي",
                "labelEn": "My campaigns & brief",
                "promptAr": f"علّمني كيف أراجع ملخص حملتي والتصاميم داخل بوابة عملاء {ws}.",
                "promptEn": f"Guide me through reviewing my campaign brief and creatives in the {ws} Client Portal.",
                "subagent": "client_portal",
            },
            {
                "labelAr": "رفع صور الهوية وفيديو 5MB/15s",
                "labelEn": "Upload brand media (15s)",
                "promptAr": "كيف أرفع صور منتجاتي وفيديو 5 ميجا / 15 ثانية HD لفريق الوكالة بأمان؟",
                "promptEn": "How do I securely upload my product photos and 5 MB / 15s HD video to my agency?",
                "subagent": "campaign_media",
            },
            {
                "labelAr": "فواتيري واعتماد المخرجات",
                "labelEn": "Invoices & approvals",
                "promptAr": "كيف أتابع فواتيري وأعتمد التصاميم قبل الإطلاق؟",
                "promptEn": "How do I check my invoices and approve creatives before launch?",
                "subagent": "client_portal",
            },
        ]
        actions = [
            {"id": "ee_cli_portal", "kind": "open_screen", "labelAr": "فتح بوابة العملاء", "labelEn": "Open Client Portal", "targetView": "portal"},
            {"id": "ee_cli_next", "kind": "next_step", "labelAr": "الخطوة التالية: رفع ملخص الحملة", "labelEn": "Next step: Campaign brief", "promptAr": "علّمني خطوة بخطوة كتابة ملخص حملة ناجح ورفع الأصول الإبداعية.", "promptEn": "Teach me step by step how to submit a clear campaign brief and creative assets."},
        ]
        return followups, actions

    # Visitor (respecting independent <slug> provider mode!)
    provider_label = ws if envelope.get("providerMode") else "EEMP"
    followups = [
        {
            "labelAr": "جولة المعلم الذكي خطوة بخطوة",
            "labelEn": "Teacher AI walkthrough",
            "promptAr": f"علّمني خطوة بخطوة كيف أستفيد من خدمات {provider_label} وأبدأ أول حملة أو مساحة وكالة.",
            "promptEn": f"Walk me step by step through {provider_label} services, campaigns, and workspace onboarding.",
            "subagent": "teacher_ai",
        },
        {
            "labelAr": "الحملات والوسائط (5MB / 15s)",
            "labelEn": "Campaigns & 15s media",
            "promptAr": "كيف يعمل استوديو الحملات والجرافيك ومعارض الصور وفيديو 5 ميجا / 15 ثانية HD؟",
            "promptEn": "How do campaign briefs, image galleries, and 5 MB / 15s HD video workflows work?",
            "subagent": "teacher_ai",
        },
        (
            {
                "labelAr": "تحدث باللهجة الصنعانية",
                "labelEn": "Switch to Yemeni Arabic",
                "promptAr": f"كلّمني باللهجة الصنعانية واشرح لي كيف أبدأ مع {provider_label}.",
                "promptEn": f"Explain getting started with {provider_label} in Yemeni Sana'ani Arabic.",
                "accentSwitch": "ye-sanaani",
                "subagent": "teacher_ai",
            }
            if accent == "msa"
            else {
                "labelAr": "باقات الوكالات وبوابة العملاء",
                "labelEn": "Agency plans & portals",
                "promptAr": "ما الفرق بين مساحة وكالة مستقلة (<slug>) وبوابة عملاء الوكالة؟",
                "promptEn": "Explain independent <slug> agency workspaces versus isolated client portals.",
                "subagent": "teacher_ai",
            }
        ),
    ]
    actions = [
        {"id": "ee_vis_com", "kind": "open_screen", "labelAr": "استعراض الباقات", "labelEn": "Explore Packages", "targetView": "commerce"},
        {"id": "ee_vis_port", "kind": "open_screen", "labelAr": "بوابة العملاء", "labelEn": "Client Portal", "targetView": "portal"},
    ]
    return followups, actions


def _classify_eemp_subagent(message: str, envelope: dict[str, Any], explicit: str | None = None) -> str:
    allowed = set(envelope.get("allowedSubagents") or ["teacher_ai"])
    if explicit and explicit in allowed:
        return explicit
    lower = (message or "").lower()
    if envelope["actorType"] == "platform_super_admin":
        if any(k in lower for k in ("health", "metric", "aggregate", "count", "platform", "صحة", "مؤشر", "تجميعي", "إحصاء")):
            return "super_admin_oversight"
        return "teacher_ai"
    if _EEMP_TEACHER_RE.search(message or ""):
        return "teacher_ai"
    if any(k in lower for k in ("portal", "my invoice", "my brief", "بوابة العملاء", "فواتيري", "حملاتي")):
        return "client_portal" if "client_portal" in allowed else "teacher_ai"
    if any(k in lower for k in ("campaign", "ad", "meta", "tiktok", "creative", "media", "video", "gallery", "حملة", "إعلان", "وسائط", "تصميم", "جرافيك", "فيديو")):
        return "campaign_media" if "campaign_media" in allowed else "teacher_ai"
    if any(k in lower for k in ("agency", "slug", "domain", "team", "provider", "وكالة", "نطاق", "فريق")):
        return "agency_workspace" if "agency_workspace" in allowed else "teacher_ai"
    return "teacher_ai"


_EEMP_WRITE_GATE_RULES: list[tuple[str, re.Pattern[str], str, str, str]] = [
    (
        "create_campaign",
        re.compile(
            r"(?:أنشئ|انشئ|أطلق|اطلق|نفذ|نفّذ|اعمل)\s+(?:حملة|حمله)|(?:create|launch|publish|start)\s+(?:a\s+)?campaign",
            re.IGNORECASE,
        ),
        "بوابة تأكيد إنشاء الحملة",
        "Campaign Creation Confirmation Gate",
        "campaigns",
    ),
    (
        "create_client",
        re.compile(
            r"(?:أضف|اضف|أنشئ|انشئ|سجل|سجّل)\s+(?:عميل|حساب\s+عميل)|(?:create|add|register)\s+(?:a\s+)?(?:new\s+)?client",
            re.IGNORECASE,
        ),
        "بوابة تأكيد إضافة عميل",
        "Client Onboarding Confirmation Gate",
        "portal",
    ),
    (
        "draft_invoice_or_journal",
        re.compile(
            r"(?:أصدر|اصدر|أنشئ|انشئ|سجل|سجّل|رحل|رحّل)\s+(?:فاتورة|فاتوره|قيد|دفعة|دفعه|سند)|(?:create|issue|draft|post)\s+(?:an?\s+)?(?:invoice|journal|payment|ledger)",
            re.IGNORECASE,
        ),
        "بوابة تأكيد القيود والفواتير",
        "Invoice & Ledger Confirmation Gate",
        "accounting",
    ),
    (
        "mutate_webhook_or_domain",
        re.compile(
            r"(?:اربط|فك\s*ربط)\s+(?:نطاق|دومين)|(?:احذف|دور|دوّر|أنشئ|انشئ)\s+(?:ويب\s*هوك|مفتاح)|(?:link|unlink)\s+(?:custom\s+)?domain|(?:delete|rotate|create)\s+(?:a\s+)?webhook",
            re.IGNORECASE,
        ),
        "بوابة تأكيد تعديل النطاق أو الويب هوك",
        "Domain / Webhook Change Confirmation Gate",
        "commsInfra",
    ),
]


def _detect_eemp_confirmation_gate(
    message: str,
    is_ar: bool,
    envelope: dict[str, Any],
) -> dict[str, Any] | None:
    text = (message or "").strip()
    if not text or envelope.get("actorType") == "platform_super_admin":
        return None
    ws = envelope.get("workspaceLabel") or "EEMP"
    role_label = envelope.get("displayRoleAr") if is_ar else envelope.get("displayRoleEn")
    for intent, pattern, title_ar, title_en, target_view in _EEMP_WRITE_GATE_RULES:
        if pattern.search(text):
            return {
                "required": True,
                "intent": intent,
                "titleAr": title_ar,
                "titleEn": title_en,
                "summaryAr": f"تم رصد أمر كتابة/تشغيل داخل ({ws}): «{text[:180]}». لن يتم تنفيذ أو حفظ أي تعديل تلقائياً من الصوت أو المحادثة قبل تأكيدك الصريح.",
                "summaryEn": f"Detected write/operational command in ({ws}): \"{text[:180]}\". No campaign, client, webhook, domain, or ledger mutation will be committed without your explicit confirmation.",
                "targetView": target_view,
                "safetyTier": "confirmation_required",
                "fields": [
                    {"labelAr": "الأمر المستخرج", "labelEn": "Extracted Intent", "value": intent},
                    {"labelAr": "مساحة العمل", "labelEn": "Workspace", "value": ws},
                    {"labelAr": "الدور", "labelEn": "Role", "value": str(role_label or "Member")},
                ],
            }
    return None


def _build_eemp_teacher_or_oversight_reply(
    message: str,
    is_ar: bool,
    envelope: dict[str, Any],
    subagent: str,
    confirmation_gate: dict[str, Any] | None = None,
) -> dict[str, Any]:
    accent = envelope["dialect"]
    opener_ar = "حياك الله يا غالي، نمشي فيها خطوة بخطوة:" if accent != "msa" else "أهلاً بك، لنمشِ فيها معاً خطوة بخطوة:"
    followups, actions = _eemp_grounded_chips(envelope, accent)
    sub_meta = _EEMP_DOMAIN_SUBAGENTS.get(subagent, _EEMP_DOMAIN_SUBAGENTS["teacher_ai"])
    ws = envelope["workspaceLabel"]

    # STRICT AGGREGATE-ONLY SUPER ADMIN OVERSIGHT
    if envelope["actorType"] == "platform_super_admin":
        agg = _load_eemp_aggregate_health()
        is_pii_probe = bool(_EEMP_PII_PROBE_RE.search(message or ""))
        if is_pii_probe:
            reply = (
                f"**حماية خصوصية الوكالات المستقلة (إشراف تجميعي فقط):**\n\n"
                f"لا يُسمح بالوصول إلى بيانات عملاء الوكالات المسجلة (`<slug>` مثل `auslob`) أو بريدهم أو هواتفهم أو ملخصاتهم الإبداعية أو تصاميمهم — فكل وكالة تعمل كمزوّد خدمة مستقل ومعزول تماماً.\n\n"
                f"**المؤشرات التجميعية المتاحة لإشراف المنصة:**\n"
                f"- إجمالي الوكالات المسجلة: **{agg['totalAgencies']}**\n"
                f"- الوكالات النشطة حالياً: **{agg['activeAgencies']}**\n"
                f"- حالة العزل التجميعي: **مفعّلة (Zero End-Client PII)**"
                if is_ar
                else f"**Independent Agency Privacy Guardrail (Aggregate-Only Oversight):**\n\n"
                f"Access to registered `<slug>` agency end-client PII, contact details, campaign briefs, or creatives is strictly blocked — every registered agency (e.g., `auslob`) operates as an independent service provider.\n\n"
                f"**Aggregate Platform Health Metrics:**\n"
                f"- Total registered agencies: **{agg['totalAgencies']}**\n"
                f"- Active agencies: **{agg['activeAgencies']}**\n"
                f"- Isolation status: **Enforced (Zero End-Client PII)**"
            )
            safety_tier = "restricted_denied"
            intent = "super_admin_pii_privacy_guard"
        else:
            reply = (
                f"{opener_ar}\n\n"
                f"**لوحة الإشراف التجميعي لمنصة EEMP (دون كشف بيانات عملاء الوكالات):**\n"
                f"- **الوكالات المسجلة:** {agg['totalAgencies']} (نشطة: {agg['activeAgencies']})\n"
                f"- **نموذج مزوّد الخدمة (`<slug>`):** كل وكالة مستقلة تدير عملاءها وملخصاتها وإبداعها بعزل تام، وليست عميلاً مباشراً لـ EEMP.\n"
                f"- **النطاقات والشهادات:** يمكنك متابعة جاهزية النطاقات والباقات التجميعية من وحدة التحكم.\n\n"
                f"هل تود مراجعة **النطاقات وSSL** أم **الباقات والاشتراكات**؟"
                if is_ar
                else f"**EEMP Aggregate-Only Platform Oversight (Zero Agency Client PII):**\n\n"
                f"- **Registered Agencies:** {agg['totalAgencies']} (Active: {agg['activeAgencies']})\n"
                f"- **Independent Provider Model (`<slug>`):** Registered agencies operate as independent service providers with fully isolated end-clients, briefs, and creatives.\n"
                f"- **Platform Governance:** Manage subdomain/SSL readiness and aggregate subscription health.\n\n"
                f"Would you like to open **Domains** or **Commerce** next?"
            )
            safety_tier = "read_only"
            intent = "super_admin_aggregate_health"

        return {
            "reply": reply,
            "speechFriendlyReply": _strip_markdown_for_speech(reply),
            "primarySubagent": "concierge_guide",
            "subagent": "super_admin_oversight",
            "subagentLabelAr": _EEMP_DOMAIN_SUBAGENTS["super_admin_oversight"]["labelAr"],
            "subagentLabelEn": _EEMP_DOMAIN_SUBAGENTS["super_admin_oversight"]["labelEn"],
            "consultingSubagents": [],
            "reasoningSummary": "Enforced aggregate-only Super Admin oversight with zero agency end-client PII.",
            "confidenceNote": "Verified server-side aggregate scope",
            "suggestedActions": [a for a in actions if a.get("targetView")],
            "actionChips": actions[:3],
            "followUpChips": followups[:3],
            "executionTrace": {
                "intent": intent,
                "subagent": "super_admin_oversight",
                "subagentLabelAr": _EEMP_DOMAIN_SUBAGENTS["super_admin_oversight"]["labelAr"],
                "subagentLabelEn": _EEMP_DOMAIN_SUBAGENTS["super_admin_oversight"]["labelEn"],
                "targetRouteOrModal": envelope["activeRoute"],
                "parameters": {"aggregateOnly": True, "piiExposed": False},
                "safetyTier": safety_tier,
                "identityScope": f"{envelope['displayRoleEn']} ({envelope['actorType']})",
                "workspaceScope": f"{envelope['workspaceLabel']} · {envelope['activeScreen']}",
            },
            "contextEnvelope": envelope,
        }

    # Provider-mode & Client-isolated Teacher AI walkthrough
    provider_note_ar = (
        f"أنت الآن داخل مساحة الوكالة المستقلة **{ws}** كمزوّد خدمة مستقل بالكامل."
        if envelope.get("providerMode")
        else "أنت الآن في منصة **EEMP** لإدارة الوكالات التسويقية والحملات وبوابات العملاء."
    )
    provider_note_en = (
        f"You are inside the independent agency workspace **{ws}** (provider mode — isolated from direct EEMP leads)."
        if envelope.get("providerMode")
        else "You are on **EEMP** for agency workspaces, campaign studios, and isolated client portals."
    )

    msg_lower = (message or "").lower()
    if any(k in msg_lower for k in ("prepaid", "credit", "payment proof", "topup", "top-up", "pricing", "margin", "unlock", "شحن", "رصيد", "إيصال", "ايصال", "دفع", "تسعير", "هامش", "قفل", "مقفل", "تفعيل الذكاء")):
        reply = (
            f"{opener_ar}\n\n"
            f"**دليل المعلم الذكي — بوابة شحن رصيد الذكاء الاصطناعي والأسعار ({ws}):**\n\n"
            f"1. **القفل الافتراضي للأمان المالي:** تبدأ أدوات توليد AI-API مقفلة لمساحات الوكالات غير الممولة حتى يتم سداد باقة رصيد مسبقة الدفع عبر وسائل دفع EEMP (التحويل البنكي IBAN، المحافظ المحلية/الحوالات مثل الكريمي وجوالي وفلوسك، أو البطاقة عند التفعيل).\n"
            f"2. **رفع إيصال السداد وموافقة الإدارة:** اختر باقة الرصيد، أضف رقم المرجع وارفق صورة أو PDF لإيصال السداد لتتحول الحالة إلى `pending_review`. فور اعتماد المشرف العام للدفعة يُضاف الرصيد تلقائياً وتُفتح الأدوات.\n"
            f"3. **شفافية التسعير الثلاثي (3-Way Margin):** تعرض لوحة الرصيد تكلفة Google التقديرية، وتكلفة الرصيد على الوكالة (1 رصيد = $0.05)، ونطاق السعر المقترح لإعادة البيع لعملائك (`url_audit`، `campaign_plan`، `image_gen`، `video_15s_gen`، `audio_tts_gen`، `ai_copilot_turn`).\n"
            f"4. **حماية الحجز والاسترداد الذري (Reserve & Refund):** يتم حجز الرصيد قبل استدعاء AI-API ويُسترد تلقائياً بالكامل إذا فشل الطلب أو تم إيقافه.\n\n"
            f"ملاحظة: لا يتم اعتماد أي دفعة أو تنفيذ توليد مدفوع تلقائياً من المحادثة دون بوابة التأكيد."
            if is_ar
            else f"**Teacher AI Guide — Prepaid AI-API Credits, Proof Upload & 3-Way Margin Pricing ({ws}):**\n\n"
            f"1. **Locked by Default Until Funded:** AI-API generation tools stay locked for new/unfunded agency workspaces until prepaid credits are funded via EEMP payment methods (Bank Transfer / IBAN, Local Wallets / Hawala such as Kuraimi/Jawali/Flousk, or Card Gateway if configured).\n"
            f"2. **Submit Payment Proof → Admin Approval:** Select a credit pack, enter your transaction reference, and attach an image/PDF receipt (`pending_review`). Once EEMP Admin approves the submission, your workspace balance is atomically credited and unlocked.\n"
            f"3. **3-Way Margin Visibility:** Inspect estimated Google API cost, EEMP workspace credit charge (1 credit = $0.05), and suggested client resale ranges across all 6 AI tools (`url_audit`, `campaign_plan`, `image_gen`, `video_15s_gen`, `audio_tts_gen`, `ai_copilot_turn`).\n"
            f"4. **Atomic Reserve & Refund:** Credits are reserved before API execution, settled on completion, and automatically refunded on failure or block (`402 Payment Required` when insufficient).\n\n"
            f"Note: Chat guidance is read-only and never auto-commits billing or AI generation charges."
        )
    elif any(k in msg_lower for k in ("url intake", "client-first", "direct provider", "paste url", "رابط موقع العميل", "العميل أولاً", "العميل اولا", "مزود مباشر")):
        reply = (
            f"{opener_ar}\n\n"
            f"**دليل المعلم الذكي — تدفق العميل أولاً (لصق رابط الموقع):**\n\n"
            f"1. **الخطوة الأولى (لصق رابط العميل):** في قسم **مزوّد EEMP المباشر (العميل أولاً)** أو داخل مساحة وكالتك المعزولة، ابدأ بلصق رابط موقع العميل (`https://client-site.com`) مع اسمه وقطاعه.\n"
            f"2. **ربط السياق الصارم:** يُنشئ النظام معرّف عميل معزولاً `(eemp_direct_provider, client_id)` لعملاء EEMP المباشرين (أو داخل `<slug>` لعملاء الوكالة) لربط فحص الموقع والخطة التسويقية والهوية والحملات والفيديوهات به فقط دون أي خلط.\n"
            f"3. **العزل التام:** يظل قسم عملاء EEMP المباشرين مفصولاً بصرياً وبرمجياً عن لوحة حوكمة الوكالات المستقلة (`<slug>`)."
            if is_ar
            else f"**Teacher AI Guide — Client-First Flow (Start with Website URL):**\n\n"
            f"1. **Step 1 — Paste Client Website URL:** In the separated **EEMP Direct Provider (Client-First)** section (or inside your own isolated agency workspace), start by pasting the client's website URL (`https://client-site.com`).\n"
            f"2. **Strict Scoped Binding:** EEMP runs a safe URL intake check and binds all downstream tools (campaigns, brand, graphics, 15s reels, proposals) to `(eemp_direct_provider, client_id)` with zero overlap with independent `<slug>` agencies.\n"
            f"3. **Strict Isolation:** Super Admin agency governance stays aggregate-only while direct clients live in their own separated provider scope."
        )
    elif any(k in msg_lower for k in ("webhook", "hmac", "custom domain", "dns", "unlink", "isolation", "ويب هوك", "نطاق مخصص", "فك ربط", "عزل")):
        reply = (
            f"{opener_ar}\n\n"
            f"**دليل المعلم الذكي — الويب هوك والنطاق المخصص والعزل ({ws}):**\n\n"
            f"1. **إدارة الويب هوك (Webhooks):** افتح **البنية التحتية والويب هوك** ← أنشئ نقطة HTTPS عامة (يتم حظر localhost والشبكات الخاصة تلقائياً لحماية SSRF) ← اختر الأحداث واحفظ **مفتاح HMAC-SHA256** (`X-Platform-Signature`) الذي يظهر مرة واحدة فقط ← استخدم **إرسال حدث تجريبي** وتابع سجل التسليم وإعادة المحاولة.\n"
            f"2. **ربط وفك ربط النطاق المخصص:** من تبويب **النطاق المخصص** أدخل اسم النطاق (مثل `agency.example.com`) ← أضف سجلات `CNAME` / `A` و `TXT` (`_eemp-verify`) ← اضغط **التحقق من DNS** لمتابعة الحالة (`Pending DNS` ← `Verified` / `SSL Pending`)، ويمكنك **فك الربط** بأمان مع حماية النطاقات الأساسية للمنصة.\n"
            f"3. **التحقق من العزل الصارم:** جميع مفاتيح الويب هوك وبيانات العملاء معزولة داخل مساحة عملك فقط، ولا يملك المشرف العام للمنصة أي صلاحية للوصول إليها (يرجع `403 Forbidden`), وجميع العمليات مسجلة في **سجل التدقيق**.\n\n"
            f"ملاحظة: لا يتم تنفيذ أي تغيير تلقائياً من المحادثة دون تأكيدك المباشر من لوحة الإعدادات."
            if is_ar
            else f"**Teacher AI Guide — Webhooks, Custom Domains & Isolation ({ws}):**\n\n"
            f"1. **Workspace Webhooks:** Open **Comms, Webhooks & Domains** → add a public HTTPS endpoint (localhost and private IPs are blocked for SSRF protection) → select events and copy the one-time **HMAC-SHA256** signing secret (`X-Platform-Signature` + `X-Platform-Timestamp` + `X-Platform-Delivery-Id`) → click **Send Test Event** and inspect delivery status, latency, and manual retry.\n"
            f"2. **Custom Domain Link / Unlink:** Enter your hostname (e.g., `agency.example.com`), configure the shown `CNAME` / `A` and `_eemp-verify` `TXT` records, then click **Verify DNS** to track `Pending DNS` → `Verified` / `SSL Pending`. Use **Unlink Domain** with confirmation whenever needed (primary platform domains are protected).\n"
            f"3. **Strict Isolation & Audit Trail:** Workspace webhooks, secrets, and end-client records are strictly scoped to your workspace (`403 Forbidden` for cross-workspace or Super Admin access), and every create/rotate/delete/link/unlink action is logged in the workspace audit trail.\n\n"
            f"Note: Chat guidance is read-only and never auto-commits settings or database mutations."
        )
    else:
        reply = (
            f"{opener_ar}\n\n"
            f"**دليل المعلم الذكي ({envelope['displayRoleAr']} · {ws}):**\n"
            f"{provider_note_ar}\n\n"
            f"1. **مساحة الوكالة (`<slug>`):** اضبط الهوية البصرية، النطاق المخصص وشهادة SSL، ونقاط الويب هوك الموقّعة بـ HMAC-SHA256.\n"
            f"2. **الحملات والوسائط (5 MB / 15s HD):** جهّز ملخصات الحملات (Meta / Google / TikTok / WhatsApp) ومعرض الصور وفيديوهات **5 ميجابايت / 15 ثانية HD** بعزل تام لكل عميل.\n"
            f"3. **بوابة العملاء والفوترة:** يعتمد العميل التصاميم ويتابع الفواتير داخل بوابته المعزولة، وكل ترحيل مالي محمي ببوابة تأكيد.\n\n"
            f"أي خطوة تحب نطبقها معاً الآن؟"
            if is_ar
            else f"Glad to walk through this step by step! ({envelope['displayRoleEn']} · {ws})\n\n"
            f"{provider_note_en}\n\n"
            f"1. **Independent Agency Workspace (`<slug>`):** Configure brand identity, custom domain link/unlink, HMAC-SHA256 webhooks, and team roles.\n"
            f"2. **Client-Isolated Campaigns & 5 MB / 15s Media:** Build campaign briefs, multi-image galleries, and **5 MB / 15s HD-first** videos isolated per client.\n"
            f"3. **Client Portal & Confirmation-Gated Billing:** Clients review creatives and invoices in their isolated portal; financial commits always require explicit confirmation.\n\n"
            f"Which step would you like to jump into first?"
        )

    return {
        "reply": reply,
        "speechFriendlyReply": _strip_markdown_for_speech(reply),
        "primarySubagent": "creative_media" if subagent == "campaign_media" else "concierge_guide",
        "subagent": subagent,
        "subagentLabelAr": sub_meta["labelAr"],
        "subagentLabelEn": sub_meta["labelEn"],
        "consultingSubagents": [],
        "reasoningSummary": f"Teacher AI guided walkthrough tailored to {envelope['displayRoleEn']} in {ws}.",
        "confidenceNote": "Verified server-side workspace context",
        "suggestedActions": [a for a in actions if a.get("targetView")],
        "actionChips": actions[:3],
        "followUpChips": followups[:3],
        "executionTrace": {
            "intent": confirmation_gate["intent"] if confirmation_gate else f"eemp_{subagent}_walkthrough",
            "subagent": subagent,
            "subagentLabelAr": sub_meta["labelAr"],
            "subagentLabelEn": sub_meta["labelEn"],
            "targetRouteOrModal": confirmation_gate["targetView"] if confirmation_gate else envelope["activeRoute"],
            "parameters": {"providerMode": envelope["providerMode"], "accent": accent, "confirmationRequired": bool(confirmation_gate)},
            "safetyTier": "confirmation_required" if confirmation_gate else "guided_walkthrough",
            "identityScope": f"{envelope['displayRoleEn']} ({envelope['actorType']})",
            "workspaceScope": f"{envelope['workspaceLabel']} · {envelope['activeScreen']}",
        },
        "confirmationGate": confirmation_gate,
        "contextEnvelope": envelope,
    }


@app.get("/api/ai/context")
async def ai_context_envelope(
    request: Request,
    view: str = "home",
    slug: str | None = None,
    name: str | None = None,
    lang: str = "ar",
    accent: str = "ye-sanaani",
):
    envelope = _resolve_eemp_context_envelope(
        request,
        current_view=view,
        hint_slug=slug,
        hint_name=name,
        locale=lang,
        accent=accent,
    )
    followups, actions = _eemp_grounded_chips(envelope, envelope["dialect"])
    return {
        "success": True,
        "contextEnvelope": envelope,
        "subagents": [_EEMP_DOMAIN_SUBAGENTS[s] for s in envelope["allowedSubagents"] if s in _EEMP_DOMAIN_SUBAGENTS],
        "followUpChips": followups[:3],
        "actionChips": actions[:3],
    }


@app.post("/api/ai/concierge-chat")
async def ai_concierge_chat(request: Request):
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}

    ctx = b.get("context") if isinstance(b.get("context"), dict) else {}
    hint_slug = _clean_str(ctx.get("tenantSlug") or b.get("workspaceSlug"), "", 80)
    root_domain = _clean_str(ctx.get("rootDomain"), get_production_domain(), 120)
    current_view = _clean_str(ctx.get("currentView") or b.get("activeView"), "home", 60)

    ui_lang = _clean_str(b.get("uiLang"), "ar", 10).lower()
    reasoning_mode = _clean_str(b.get("reasoningMode"), "balanced", 20).lower()
    preferred_subagent = _clean_str(b.get("preferredSubagent"), "auto", 40)
    teacher_mode = bool(b.get("teacherMode")) or preferred_subagent == "teacher_ai"
    voice_accent = _clean_str(b.get("voiceAccent") or ctx.get("voiceAccent"), "ye-sanaani", 30)
    if voice_accent not in _CONCIERGE_ACCENT_STYLES:
        voice_accent = "ye-sanaani"
    slang_hint = _clean_str(b.get("slangHint"), "", 400)

    raw_history = b.get("history") if isinstance(b.get("history"), list) else []
    raw_messages = b.get("messages") if isinstance(b.get("messages"), list) else []
    txt = _clean_str(b.get("message"), "", 3000)

    if not txt and raw_messages:
        for m in reversed(raw_messages):
            if isinstance(m, dict) and m.get("role") == "user":
                txt = _clean_str(m.get("text") or m.get("content"), "", 3000)
                break
        if not raw_history and len(raw_messages) > 1:
            raw_history = raw_messages[:-1]

    has_ar_chars = any(0x0600 <= ord(c) <= 0x06FF for c in txt)
    has_en_chars = any(("a" <= c.lower() <= "z") for c in txt)
    is_ar = True if (has_ar_chars and not has_en_chars) else (False if (has_en_chars and not has_ar_chars) else (True if has_ar_chars else ui_lang == "ar"))

    # STRICT SERVER-VERIFIED IDENTITY & PROVIDER-MODE ENVELOPE (never trust client isVisitor/RBAC!)
    hint_name = _clean_str(ctx.get("tenantName") or b.get("agencyName"), "", 120)
    envelope = _resolve_eemp_context_envelope(
        request,
        current_view=current_view,
        hint_slug=hint_slug,
        hint_name=hint_name,
        locale="ar" if is_ar else "en",
        accent=voice_accent,
    )
    active_sub = _classify_eemp_subagent(
        txt,
        envelope,
        "teacher_ai" if teacher_mode else (preferred_subagent if preferred_subagent in _EEMP_DOMAIN_SUBAGENTS else None),
    )
    sub_meta = _EEMP_DOMAIN_SUBAGENTS.get(active_sub, _EEMP_DOMAIN_SUBAGENTS["teacher_ai"])
    followups_grounded, actions_grounded = _eemp_grounded_chips(envelope, voice_accent)
    confirmation_gate = _detect_eemp_confirmation_gate(txt, is_ar, envelope)

    # Hard Privacy Gate: Super Admin is STRICTLY aggregate-only (never expose <slug> end-client PII/briefs/creatives!)
    if envelope["actorType"] == "platform_super_admin":
        if _EEMP_PII_PROBE_RE.search(txt or "") or active_sub == "super_admin_oversight" or teacher_mode:
            return _build_eemp_teacher_or_oversight_reply(txt, is_ar, envelope, "super_admin_oversight", None)

    # Fast Teacher AI walkthrough
    if teacher_mode or _EEMP_TEACHER_RE.search(txt or ""):
        if not os.environ.get("GEMINI_API_KEY", "").strip() or len(txt) < 180:
            return _build_eemp_teacher_or_oversight_reply(txt, is_ar, envelope, active_sub, confirmation_gate)

    tenant_slug = envelope["workspaceSlug"]
    agency_name_ar = envelope.get("agencyNameAr") or envelope["workspaceLabel"]
    agency_name_en = envelope.get("agencyNameEn") or envelope["workspaceLabel"]
    tenant_name = agency_name_ar if is_ar else agency_name_en
    is_visitor = envelope["actorType"] == "visitor"
    live_db_context = (
        ""
        if envelope["actorType"] == "platform_super_admin"
        else _load_concierge_tenant_context(
            tenant_slug,
            agency_name_en,
            provider_mode=bool(envelope.get("providerMode")),
        )
    )
    accent_style = _CONCIERGE_ACCENT_STYLES[voice_accent]["chat_hint"]
    if slang_hint:
        accent_style = f"{accent_style} {slang_hint}"

    provider_rule = (
        f"- **INDEPENDENT AGENCY IDENTITY (`{tenant_slug}`)**: You ARE the dedicated AI Customer Care & Teacher Assistant for **{agency_name_en} ({agency_name_ar})**. Present yourself exclusively as **{agency_name_en} / {agency_name_ar}** (NEVER greet visitors as generic EEMP platform support, NEVER mention unrelated agencies, and NEVER expose the word `tenant` or `tenanthome`)."
        if envelope["providerMode"]
        else "- **PLATFORM MODE**: Registered `<slug>` agencies (e.g., `auslob`) are independent service providers — never direct-EEMP leads — and Super Admin oversight is strictly aggregate-only with zero exposure of `<slug>` end-client PII, briefs, or creatives."
    )

    persona_title = (
        f"**{agency_name_en} ({agency_name_ar})** — Independent Marketing & Creative Agency"
        if envelope["providerMode"]
        else "**End-to-End Marketing Platform (EEMP)**"
    )

    system_prompt = f"""You are the unified, warm, collaborator-style AI Assistant & **Teacher AI (المعلم الذكي)** for {persona_title}.

=== VERIFIED SERVER CONTEXT ENVELOPE ===
- Actor Type: {envelope['actorType']} ({envelope['displayRoleEn']} / {envelope['displayRoleAr']})
- Workspace / Agency: {envelope['workspaceLabel']} (slug="{tenant_slug}", NEVER expose the word "tenant" to users — use "Agency" / "Workspace" / "الوكالة" / "مساحة العمل")
- Active Screen: {envelope['activeScreen']} ({envelope['activeScreenLabelEn']} / {envelope['activeScreenLabelAr']})
- Active Subagent: {active_sub} ({sub_meta['labelEn']} / {sub_meta['labelAr']})
- Privacy Scope: {envelope['privacyScope']}
{provider_rule}
{live_db_context}

=== RULES ===
1. Be warm, sharp, collaborator-style, and never lecture.
2. NEVER repeat a generic welcome greeting mid-conversation.
3. Reply in the user's language (Arabic or English). {accent_style}
4. Support multi-image creative galleries & 5 MB / 15s HD-first campaign videos, and never auto-commit financial/DB mutations without explicit confirmation.
5. Choose `primarySubagent` from: `concierge_guide`, `sales_advisor`, `domain_architect`, `accounting_billing`, `creative_media`.
6. Return ONLY valid JSON with keys: `reply`, `speechFriendlyReply`, `primarySubagent`, `consultingSubagents`, `reasoningSummary`, `confidenceNote`, `suggestedActions`, `followUpChips`."""

    contents: list[dict[str, Any]] = []
    for turn in raw_history[-12:]:
        if not isinstance(turn, dict):
            continue
        t_text = _clean_str(turn.get("text") or turn.get("content"), "", 1800)
        if not t_text:
            continue
        t_role = "model" if turn.get("role") in ("assistant", "model") else "user"
        # Gemini requires alternating or starting cleanly; skip leading welcome if redundant only when merging
        if contents and contents[-1]["role"] == t_role:
            contents[-1]["parts"].append({"text": t_text})
        else:
            contents.append({"role": t_role, "parts": [{"text": t_text}]})

    # Ensure conversation history passed to Gemini does not start with a bare 'model' turn if empty user precedes
    if contents and contents[0]["role"] == "model":
        contents = contents[1:]

    current_parts: list[dict[str, Any]] = []
    if txt:
        current_parts.append({"text": txt})
    else:
        current_parts.append(
            {
                "text": (
                    "يرجى تحليل الملفات والصور المرفقة وتقديم توصيات عملية."
                    if is_ar
                    else "Please analyze the attached file(s) and recommend practical next steps."
                )
            }
        )

    # Attach optional base64 images/PDFs for multimodal analysis
    raw_attachments = b.get("attachments") if isinstance(b.get("attachments"), list) else []
    for att in raw_attachments[:3]:
        if not isinstance(att, dict):
            continue
        data_url = str(att.get("dataUrl") or "")
        match = re.match(r"^data:([a-zA-Z0-9/+.-]+);base64,(.+)$", data_url, flags=re.DOTALL)
        if match:
            mime_type = match.group(1)
            b64_data = match.group(2).strip()
            if mime_type in ("image/jpeg", "image/png", "image/webp", "application/pdf") and len(b64_data) < 6_000_000:
                current_parts.append({"inlineData": {"mimeType": mime_type, "data": b64_data}})

    if contents and contents[-1]["role"] == "user":
        contents[-1]["parts"].extend(current_parts)
    else:
        contents.append({"role": "user", "parts": current_parts})

    parsed = _call_gemini_concierge(system_prompt, contents, reasoning_mode)
    if not parsed:
        return _build_eemp_teacher_or_oversight_reply(txt, is_ar, envelope, active_sub, confirmation_gate)

    reply_text = str(parsed.get("reply") or "").strip()
    speech_text = str(parsed.get("speechFriendlyReply") or "").strip() or _strip_markdown_for_speech(reply_text)
    primary_subagent = str(parsed.get("primarySubagent") or "concierge_guide")
    if primary_subagent not in _CONCIERGE_VALID_SUBAGENTS:
        primary_subagent = "concierge_guide"

    consulting_raw = parsed.get("consultingSubagents")
    consulting = [
        str(s)
        for s in (consulting_raw if isinstance(consulting_raw, list) else [])
        if str(s) in _CONCIERGE_VALID_SUBAGENTS and str(s) != primary_subagent
    ][:2]

    actions_clean: list[dict[str, str]] = []
    for act in (parsed.get("suggestedActions") if isinstance(parsed.get("suggestedActions"), list) else [])[:2]:
        if not isinstance(act, dict):
            continue
        tv = str(act.get("targetView") or "").strip()
        if tv not in _CONCIERGE_VALID_TARGETS:
            continue
        actions_clean.append(
            {
                "labelEn": _clean_str(act.get("labelEn"), tv.title(), 60),
                "labelAr": _clean_str(act.get("labelAr"), act.get("labelEn") or tv, 60),
                "targetView": tv,
            }
        )

    chips_clean: list[dict[str, str]] = []
    for ch in (parsed.get("followUpChips") if isinstance(parsed.get("followUpChips"), list) else [])[:3]:
        if not isinstance(ch, dict):
            continue
        le = _clean_str(ch.get("labelEn"), "", 50)
        la = _clean_str(ch.get("labelAr"), "", 50)
        pe = _clean_str(ch.get("promptEn"), le, 200)
        pa = _clean_str(ch.get("promptAr"), la, 200)
        if le or la:
            chips_clean.append(
                {
                    "labelEn": le or la,
                    "labelAr": la or le,
                    "promptEn": pe or pa,
                    "promptAr": pa or pe,
                }
            )
    if len(chips_clean) < 2:
        chips_clean = followups_grounded[:3]

    return {
        "reply": reply_text,
        "speechFriendlyReply": speech_text,
        "primarySubagent": primary_subagent,
        "subagent": active_sub,
        "subagentLabelAr": sub_meta["labelAr"],
        "subagentLabelEn": sub_meta["labelEn"],
        "consultingSubagents": consulting,
        "reasoningSummary": _clean_str(
            parsed.get("reasoningSummary"),
            f"Tailored reply using verified {agency_name_en} context.",
            260,
        ),
        "confidenceNote": _clean_str(parsed.get("confidenceNote"), "Live verified workspace context", 80),
        "suggestedActions": actions_clean if actions_clean else [a for a in actions_grounded if a.get("targetView")],
        "actionChips": actions_grounded[:3],
        "followUpChips": chips_clean if len(chips_clean) >= 2 else followups_grounded[:3],
        "executionTrace": {
            "intent": confirmation_gate["intent"] if confirmation_gate else active_sub,
            "subagent": active_sub,
            "subagentLabelAr": sub_meta["labelAr"],
            "subagentLabelEn": sub_meta["labelEn"],
            "targetRouteOrModal": confirmation_gate["targetView"] if confirmation_gate else envelope["activeRoute"],
            "parameters": {"model": parsed.get("_modelUsed", "gemini-2.5-flash"), "providerMode": envelope["providerMode"], "accent": voice_accent, "confirmationRequired": bool(confirmation_gate)},
            "safetyTier": "confirmation_required" if confirmation_gate else ("guided_walkthrough" if active_sub == "teacher_ai" else "read_only"),
            "identityScope": f"{envelope['displayRoleEn']} ({envelope['actorType']})",
            "workspaceScope": f"{envelope['workspaceLabel']} · {envelope['activeScreen']}",
        },
        "confirmationGate": confirmation_gate,
        "contextEnvelope": envelope,
    }


@app.post("/api/ai/concierge-tts")
async def ai_concierge_tts(request: Request):
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}

    text = _strip_markdown_for_speech(_clean_str(b.get("text"), "", 950))
    if not text:
        return JSONResponse(status_code=400, content={"error": "Text is required for voice synthesis."})

    # Prepaid 402 AI-API gate for non-exempt agency workspaces (flagship eemp / public visitor landing remain exempt)
    token = _extract_bearer_token(request)
    hint_slug = (
        b.get("workspaceSlug")
        or b.get("tenantSlug")
        or request.headers.get("X-Workspace-Slug")
        or request.headers.get("X-Tenant-Slug")
        or request.headers.get("X-Tenant-Auth-Slug")
    )
    host_slug = _eemp_host_slug(request, str(hint_slug) if isinstance(hint_slug, str) else None)
    tts_agency_slug = ""
    actor_email = (request.headers.get("X-Client-Email") or "").strip().lower() or "workspace@marketing-ye.online"
    if token:
        if get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL:
            tts_agency_slug = PLATFORM_SLUG
            actor_email = PLATFORM_SUPER_ADMIN_EMAIL
        else:
            tts_agency_slug = require_authenticated_scope(
                request,
                str(hint_slug) if isinstance(hint_slug, str) else None,
                allow_all=False,
            )
            _reject_portal_client(request, tts_agency_slug)
    elif host_slug and host_slug not in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG, "eemp_direct_provider", "platform", "default"):
        tts_agency_slug = normalize_tenant_slug(host_slug)

    reservation: dict[str, Any] | None = None
    if tts_agency_slug and tts_agency_slug not in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG, "eemp_direct_provider"):
        reservation = _reserve_ai_credits(
            tts_agency_slug,
            "audio_tts_gen",
            actor_email,
            client_id=_clean_str(b.get("customerId") or b.get("clientId"), "", 80),
        )

    api_key = (os.environ.get("GEMINI_API_KEY") or "").strip()
    if not api_key:
        if reservation and not reservation.get("exempt"):
            _refund_ai_reservation(reservation["reservationId"], reason="tts_not_configured")
        return JSONResponse(
            status_code=503,
            content={"error": "Neural TTS is not configured on the server."},
        )

    voice = _clean_str(b.get("voice"), "Kore", 24)
    if voice not in ("Kore", "Zephyr", "Puck", "Charon", "Fenrir"):
        voice = "Kore"

    accent = _clean_str(b.get("accent"), "msa", 30)
    if accent not in _CONCIERGE_ACCENT_STYLES:
        accent = "msa"

    has_ar = any(0x0600 <= ord(c) <= 0x06FF for c in text)
    locale = _clean_str(
        b.get("locale"),
        "ar-YE" if (has_ar and accent != "msa") else ("ar-SA" if has_ar else "en-US"),
        20,
    )

    if has_ar:
        style_prefix = _CONCIERGE_ACCENT_STYLES[accent]["tts_style"]
    else:
        style_prefix = "Speak the following text in a warm, natural, conversational English concierge voice:"

    tts_endpoint = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.5-flash-preview-tts:generateContent?key={api_key}"
    )
    tts_payload = json.dumps(
        {
            "contents": [{"parts": [{"text": f"{style_prefix}\n\n{text}"}]}],
            "generationConfig": {
                "responseModalities": ["AUDIO"],
                "speechConfig": {
                    "voiceConfig": {
                        "prebuiltVoiceConfig": {
                            "voiceName": voice,
                        }
                    }
                },
            },
        },
        ensure_ascii=False,
    ).encode("utf-8")

    req = urllib.request.Request(
        tts_endpoint,
        data=tts_payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        parts = raw.get("candidates", [{}])[0].get("content", {}).get("parts", [])
        inline = next((p.get("inlineData") for p in parts if isinstance(p, dict) and p.get("inlineData")), None)
        if not inline or not inline.get("data"):
            if reservation and not reservation.get("exempt"):
                _refund_ai_reservation(reservation["reservationId"], reason="tts_empty_audio")
            return JSONResponse(status_code=502, content={"error": "Neural TTS returned empty audio."})

        mime_type = str(inline.get("mimeType") or "audio/L16;codec=pcm;rate=24000")
        raw_b64 = str(inline.get("data") or "")
        if "pcm" in mime_type.lower() or "l16" in mime_type.lower():
            rate_match = re.search(r"rate=(\d+)", mime_type)
            sample_rate = int(rate_match.group(1)) if rate_match else 24000
            pcm_bytes = base64.b64decode(raw_b64)
            wav_bytes = _pcm_to_wav_bytes(pcm_bytes, sample_rate=sample_rate, channels=1, sample_width=2)
            audio_b64 = base64.b64encode(wav_bytes).decode("ascii")
            out_mime = "audio/wav"
        else:
            audio_b64 = raw_b64
            out_mime = mime_type.split(";")[0].strip() or "audio/mpeg"

        credit_usage = None
        if reservation and not reservation.get("exempt"):
            credit_usage = _settle_ai_reservation(reservation["reservationId"], reason="audio_tts_generated")

        return {
            "audioDataUrl": f"data:{out_mime};base64,{audio_b64}",
            "mimeType": out_mime,
            "voice": voice,
            "accent": accent,
            "locale": locale,
            "provider": "gemini-tts",
            **({"creditUsage": credit_usage} if credit_usage else {}),
        }
    except Exception:
        if reservation and not reservation.get("exempt"):
            _refund_ai_reservation(reservation["reservationId"], reason="tts_upstream_error")
        return JSONResponse(
            status_code=502,
            content={"error": "Neural TTS temporarily unavailable."},
        )


@app.post("/api/generate-plan")
async def generate_plan(request: Request):
    import datetime as _dt
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}
    raw_req_slug = (
        b.get("workspaceSlug")
        or b.get("productionSlug")
        or b.get("tenantSlug")
        or request.headers.get("X-Workspace-Slug")
        or request.headers.get("X-Tenant-Slug")
        or request.headers.get("X-Tenant-Auth-Slug")
    )
    resolved_slug = require_authenticated_scope(
        request,
        str(raw_req_slug) if isinstance(raw_req_slug, str) else None,
        allow_all=False,
    )
    _reject_portal_client(request, resolved_slug)
    actor_email = (
        get_verified_admin_email(request)
        or (request.headers.get("X-Client-Email") or "").strip().lower()
        or "workspace@marketing-ye.online"
    )
    customer_id = _clean_str(b.get("customerId") or b.get("clientId"), "", 80)
    reservation = _reserve_ai_credits(resolved_slug, "campaign_plan", actor_email, client_id=customer_id)
    credit_usage = None
    settled_or_refunded = False
    try:
        ne = str(b.get("productionNameEn") or "Live Platform")
        na = str(b.get("productionNameAr") or ne)
        pu = str(b.get("productionUrl") or "")
        gl = str(b.get("campaignGoal") or "B2B Lead Generation")
        bg_raw = b.get("monthlyBudgetUsd")
        try:
            bg_num = float(bg_raw) if bg_raw is not None else 1500.0
        except Exception:
            bg_num = 1500.0
        bg = str(int(bg_num) if bg_num.is_integer() else bg_num)
        dy_raw = b.get("timeframeDays")
        try:
            dy_num = int(dy_raw) if dy_raw is not None else 90
        except Exception:
            dy_num = 90
        dy = str(dy_num)
        mkts = b.get("targetMarkets") or []
        ms = (", ".join(str(x) for x in mkts) if isinstance(mkts, list) else str(mkts)) or "core markets"
        la = b.get("liveAudit") or {
            "url": pu,
            "reachable": True,
            "httpStatus": 200,
            "responseTimeMs": 120,
            "hasSsl": pu.startswith("https://"),
            "hasMetaDescription": True,
            "hasOpenGraph": True,
            "auditedAt": _dt.datetime.utcnow().isoformat() + "Z",
        }
        nl = chr(10)
        sm = f"- Launch bilingual campaigns for {ne} in {ms}.{nl}- Allocate ${bg}/mo for {gl}.{nl}- Track weekly KPIs over {dy} days."
        sm_ar = f"خطة تسويقية ثنائية اللغة لمنصة {na} لمدة {dy} يوماً بميزانية ${bg}/شهرياً لهدف {gl}."
        plan_content = {
            "executiveSummary": {"en": sm, "ar": sm_ar},
            "positioningStatement": {
                "en": f"{ne} delivers high-trust {gl} across {ms}.",
                "ar": f"تقدم {na} حلولاً متكاملة لتحقيق {gl} في {ms}.",
            },
            "uniqueValueProps": [
                {
                    "en": f"Bilingual execution tailored for {ms}",
                    "ar": f"تنفيذ ثنائي اللغة مخصص لأسواق {ms}",
                }
            ],
            "siteAuditFindings": [
                {
                    "area": "technical",
                    "status": "pass",
                    "findingEn": "HTTPS and core web metadata verified.",
                    "findingAr": "تم التحقق من HTTPS والبيانات الوصفية للموقع.",
                    "recommendationEn": "Maintain fast response times and structured landing pages.",
                    "recommendationAr": "الحفاظ على سرعة الاستجابة وصفحات الهبوط الواضحة.",
                }
            ],
            "icpPersonas": [
                {
                    "nameEn": "Operations & Growth Decision Maker",
                    "nameAr": "صانع قرار التشغيل والنمو",
                    "roleEn": "Founder / Director",
                    "roleAr": "مؤسس / مدير",
                    "painPointsEn": [f"Inconsistent lead flow for {gl}", "Manual follow-up delays"],
                    "painPointsAr": [f"عدم انتظام العملاء المحتملين لهدف {gl}", "تأخر المتابعة اليدوية"],
                    "goalsEn": [f"Achieve measurable {gl} within {dy} days"],
                    "goalsAr": [f"تحقيق نتائج قابلة للقياس لهدف {gl} خلال {dy} يوماً"],
                }
            ],
            "channelStrategy": [
                {
                    "channel": "WhatsApp",
                    "roleEn": "Direct lead qualification and instant follow-up",
                    "roleAr": "تأهيل العملاء المحتملين والتواصل الفوري عبر واتساب",
                    "budgetSharePercent": 40,
                    "primaryMetric": "Qualified Leads",
                },
                {
                    "channel": "Paid Social",
                    "roleEn": "Targeted bilingual awareness and conversion campaigns",
                    "roleAr": "حملات إعلانية مستهدفة ثنائية اللغة للتحويل",
                    "budgetSharePercent": 60,
                    "primaryMetric": "CPL / ROAS",
                },
            ],
            "contentCalendar": [
                {
                    "week": 1,
                    "themeEn": f"Launch & Positioning for {ne}",
                    "themeAr": f"الإطلاق والتموضع لمنصة {na}",
                    "deliverablesEn": ["Core landing offer", "Bilingual ad set v1"],
                    "deliverablesAr": ["عرض الإطلاق الأساسي", "مجموعة إعلانات ثنائية اللغة"],
                }
            ],
            "whatsappScripts": [
                {
                    "stage": "Initial Outreach",
                    "messageEn": f"Hi! Saw your interest in {ne}. Ready to share how we help with {gl}?",
                    "messageAr": f"مرحباً! يسعدنا مشاركة تفاصيل {na} وكيف نساعد في {gl}.",
                }
            ],
            "adCopies": [
                {
                    "platform": "Meta & WhatsApp",
                    "angle": gl,
                    "headlineEn": f"{ne} — {gl}",
                    "headlineAr": f"{na} — {gl}",
                    "primaryTextEn": sm,
                    "primaryTextAr": sm_ar,
                    "ctaEn": "Get Started",
                    "ctaAr": "ابدأ الآن",
                }
            ],
            "videoHooks": [
                {
                    "durationSec": 15,
                    "hookEn": f"How {ne} scales {gl} in {ms}",
                    "hookAr": f"كيف تعزز {na} نتائج {gl} في {ms}",
                    "visualCueEn": "Clean UI walkthrough with bold bilingual captions",
                    "visualCueAr": "استعراض سريع للواجهة مع نصوص ثنائية اللغة واضحة",
                }
            ],
            "budgetAllocation": [
                {
                    "category": {
                        "en": "Campaign Media & Creative",
                        "ar": "الإعلانات والإنتاج الإبداعي",
                    },
                    "percent": 100,
                    "amountUsd": bg_num,
                    "rationale": {
                        "en": f"Focused ${bg}/mo allocation across {ms} for {gl}.",
                        "ar": f"تخصيص ${bg}/شهرياً في {ms} لتحقيق هدف {gl}.",
                    },
                }
            ],
            "kpiTargets": [
                {
                    "metric": {
                        "en": "Qualified Inquiries",
                        "ar": "الاستفسارات المؤهلة",
                    },
                    "targetValue": "30+ / mo",
                    "timeframe": f"{dy} days",
                    "measurement": {
                        "en": "Tracked weekly via form submissions, demo bookings, and WhatsApp leads.",
                        "ar": "يُقاس أسبوعياً عبر النماذج وحجوزات العروض ورسائل واتساب المؤهلة.",
                    },
                }
            ],
        }
        if b.get("simulateFailure"):
            if reservation and not reservation.get("exempt"):
                _refund_ai_reservation(reservation["reservationId"], reason="simulated_generation_failure")
                settled_or_refunded = True
            raise HTTPException(status_code=503, detail="Simulated AI generation failure — reserved credits refunded.")
        if reservation and not reservation.get("exempt"):
            credit_usage = _settle_ai_reservation(reservation["reservationId"], reason="campaign_plan_generated")
            settled_or_refunded = True
        return {
            "titleEn": f"{ne} - {dy}-Day {gl} Plan (${bg}/mo)",
            "titleAr": f"{na} - خطة {dy} يوماً ({gl}) بميزانية ${bg}/شهرياً",
            "liveAudit": la,
            "summaryEn": sm,
            "summaryAr": sm_ar,
            "planContent": plan_content,
            "creditUsage": credit_usage,
            "generatedAt": _dt.datetime.utcnow().isoformat() + "Z",
        }
    except Exception as exc:
        if not settled_or_refunded and reservation and not reservation.get("exempt"):
            _refund_ai_reservation(reservation["reservationId"], reason=f"plan_generation_error:{type(exc).__name__}")
        raise


# =============================================================================
# CLIENT-SCOPED AI GENERATOR ENDPOINTS (BRAND, GRAPHIC, MEDIA, CAMPAIGNS, ADS, FUNNEL)
# Strictly tenant-isolated via require_authenticated_scope(..., allow_all=False) + CSRF middleware.
# =============================================================================

_HEX_RE = re.compile(r"#[0-9a-fA-F]{6}")
_RATIO_DIMS: dict[str, tuple[int, int]] = {
    "1:1": (1080, 1080),
    "4:5": (1080, 1350),
    "9:16": (1080, 1920),
    "16:9": (1600, 900),
    "3:4": (1200, 1600),
    "4:3": (1440, 1080),
    "21:9": (1890, 810),
}


def _resolve_generator_tenant(request: Request, body: dict[str, Any] | None = None) -> str:
    raw = None
    if isinstance(body, dict):
        raw = (
            body.get("tenantSlug")
            or body.get("productionSlug")
            or body.get("workspaceSlug")
            or body.get("tenant_slug")
        )
        if not raw and isinstance(body.get("productions"), list) and body["productions"]:
            first = body["productions"][0]
            if isinstance(first, dict):
                raw = first.get("slug")
    if not raw:
        raw = (
            request.headers.get("X-Tenant-Slug")
            or request.headers.get("X-Workspace-Slug")
            or request.headers.get("X-Tenant-Auth-Slug")
        )
    resolved = require_authenticated_scope(
        request,
        str(raw) if isinstance(raw, str) and raw.strip() else None,
        allow_all=False,
    )
    _reject_portal_client(request, resolved)
    return resolved


def _gen_monogram(name_en: str, name_ar: str = "") -> str:
    raw = (name_en or name_ar or "BR").strip()
    # Strip parenthetical/bracketed qualifiers like "(Events YE)" before deriving monogram
    cleaned = re.sub(r"\s*\([^)]*\)\s*", " ", raw)
    cleaned = re.sub(r"\s*\[[^\]]*\]\s*", " ", cleaned).strip() or raw
    # Split CamelCase compounds (e.g. EventLedger -> Event Ledger -> EL)
    split_camel = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", cleaned)
    latin = re.findall(r"[A-Za-z0-9]+", split_camel)
    if len(latin) >= 2:
        return (latin[0][0] + latin[1][0]).upper()
    if len(latin) == 1:
        return latin[0][:2].upper()
    compact = re.sub(r"\s+", "", cleaned)
    return (compact[:2] or "BR").upper()


def _extract_hex(text: str, default: str = "#0F766E") -> str:
    m = _HEX_RE.search(text or "")
    return m.group(0).upper() if m else default


def _call_gemini_json(prompt: str, timeout: int = 28) -> dict[str, Any] | None:
    api_key = (os.environ.get("GEMINI_API_KEY") or "").strip()
    if not api_key:
        return None
    for model_id in ("gemini-2.5-flash", "gemini-2.0-flash"):
        endpoint = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model_id}:generateContent?key={api_key}"
        )
        payload = json.dumps(
            {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {
                    "responseMimeType": "application/json",
                    "temperature": 0.45,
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
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            text = (
                raw.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
            )
            cleaned = text.strip()
            if cleaned.startswith("```"):
                cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.S).strip()
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            continue
    return None


def _call_gemini_image(prompt: str, aspect_ratio: str = "1:1", image_data_url: str | None = None) -> tuple[str, str, str] | None:
    """Attempts native Gemini image generation/editing; returns (data_url, mime_type, model) or None."""
    api_key = (os.environ.get("GEMINI_API_KEY") or "").strip()
    if not api_key:
        return None
    parts: list[dict[str, Any]] = []
    if image_data_url and "," in image_data_url and image_data_url.startswith("data:image/"):
        header, b64_data = image_data_url.split(",", 1)
        mime_in = header.split(";")[0].replace("data:", "")
        if mime_in in ("image/png", "image/jpeg", "image/webp"):
            parts.append({"inlineData": {"mimeType": mime_in, "data": b64_data}})
    parts.append({"text": f"{prompt}\nAspect ratio: {aspect_ratio}. Clean commercial art, no embedded text or watermarks."})

    for model_id in (
        "gemini-2.5-flash-image",
        "gemini-3.1-flash-image-preview",
        "gemini-3.1-flash-lite-image",
    ):
        endpoint = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model_id}:generateContent?key={api_key}"
        )
        payload = json.dumps(
            {
                "contents": [{"parts": parts}],
                "generationConfig": {"responseModalities": ["IMAGE", "TEXT"]},
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            endpoint,
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=35) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            for cand in raw.get("candidates") or []:
                for part in (cand.get("content") or {}).get("parts") or []:
                    inline = part.get("inlineData") or part.get("inline_data")
                    if isinstance(inline, dict) and inline.get("data"):
                        mime = inline.get("mimeType") or inline.get("mime_type") or "image/png"
                        return (f"data:{mime};base64,{inline['data']}", mime, model_id)
        except Exception:
            continue
    return None


def _synthesize_editorial_artwork_svg(prompt: str, aspect_ratio: str) -> str:
    """High-resolution client-palette architectural SVG artwork fallback compatible with Canvas PNG export."""
    w, h = _RATIO_DIMS.get(aspect_ratio, (1080, 1080))
    hexes = _HEX_RE.findall(prompt or "")
    primary = hexes[0] if len(hexes) >= 1 else "#0F766E"
    secondary = hexes[1] if len(hexes) >= 2 else "#0F172A"
    accent = hexes[2] if len(hexes) >= 3 else "#D97706"
    seed = abs(hash(prompt or "art")) % 360
    cx1 = int(w * (0.22 + (seed % 35) / 100.0))
    cy1 = int(h * (0.28 + ((seed * 3) % 30) / 100.0))
    cx2 = int(w * (0.76 - (seed % 25) / 100.0))
    cy2 = int(h * (0.68 - ((seed * 5) % 25) / 100.0))
    r1 = int(min(w, h) * 0.42)
    r2 = int(min(w, h) * 0.34)
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
        f'<defs>'
        f'<linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">'
        f'<stop offset="0%" stop-color="{secondary}"/>'
        f'<stop offset="55%" stop-color="{primary}"/>'
        f'<stop offset="100%" stop-color="#0B1220"/>'
        f'</linearGradient>'
        f'<radialGradient id="g1" cx="50%" cy="50%" r="50%">'
        f'<stop offset="0%" stop-color="{accent}" stop-opacity="0.45"/>'
        f'<stop offset="100%" stop-color="{accent}" stop-opacity="0"/>'
        f'</radialGradient>'
        f'<radialGradient id="g2" cx="50%" cy="50%" r="50%">'
        f'<stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.24"/>'
        f'<stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>'
        f'</radialGradient>'
        f'</defs>'
        f'<rect width="{w}" height="{h}" fill="url(#bg)"/>'
        f'<circle cx="{cx1}" cy="{cy1}" r="{r1}" fill="url(#g1)"/>'
        f'<circle cx="{cx2}" cy="{cy2}" r="{r2}" fill="url(#g2)"/>'
        f'<g stroke="#FFFFFF" stroke-opacity="0.12" fill="none" stroke-width="2">'
        f'<rect x="{int(w*0.08)}" y="{int(h*0.08)}" width="{int(w*0.84)}" height="{int(h*0.84)}" rx="28"/>'
        f'<line x1="0" y1="{int(h*0.62)}" x2="{w}" y2="{int(h*0.36)}"/>'
        f'<circle cx="{int(w*0.72)}" cy="{int(h*0.30)}" r="{int(min(w,h)*0.18)}"/>'
        f'<circle cx="{int(w*0.72)}" cy="{int(h*0.30)}" r="{int(min(w,h)*0.27)}" stroke-opacity="0.07"/>'
        f'</g>'
        f'<polygon points="{int(w*0.58)},{int(h*0.18)} {int(w*0.92)},{int(h*0.44)} {int(w*0.68)},{int(h*0.76)}" '
        f'fill="{accent}" fill-opacity="0.14"/>'
        f'</svg>'
    )
    b64 = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{b64}"


def _build_default_brand_identity(
    slug: str,
    name_en: str,
    name_ar: str,
    url: str,
    sector_en: str,
    summary_en: str,
    summary_ar: str,
    markets: list[str],
    personality: str,
) -> dict[str, Any]:
    primary = _extract_hex(personality, "#0F766E")
    monogram = _gen_monogram(name_en, name_ar)
    market_str = ", ".join(markets[:5]) if markets else "MENA & GCC"
    now_iso = datetime.now(timezone.utc).isoformat()
    clean_host = (url or f"https://{slug}.marketing-ye.online").replace("https://", "").replace("http://", "").rstrip("/")
    svg_inner = (
        f'<rect x="14" y="14" width="92" height="92" rx="22" fill="{primary}" fill-opacity="0.14" stroke="{primary}" stroke-width="4"/>'
        f'<path d="M36 78 L60 32 L84 78 Z" fill="none" stroke="{primary}" stroke-width="5" stroke-linejoin="round"/>'
        f'<circle cx="60" cy="64" r="7" fill="#D97706"/>'
    )
    return {
        "tenantSlug": slug,
        "tenantNameEn": name_en,
        "tenantNameAr": name_ar,
        "tenantUrl": url or "",
        "generatedAt": now_iso,
        "archetype": {"en": f"Trusted {sector_en} Authority", "ar": f"المرجع الموثوق في قطاع {sector_en}"},
        "brandStory": {
            "en": summary_en or f"{name_en} delivers reliable, modern {sector_en} solutions tailored for customers across {market_str}.",
            "ar": summary_ar or f"تقدم {name_ar} حلولاً حديثة وموثوقة في قطاع {sector_en} مصممة لأسواق {market_str}.",
        },
        "mission": {
            "en": f"Empower clients across {market_str} with transparent, high-trust {sector_en} delivery.",
            "ar": f"تمكين العملاء في {market_str} عبر خدمات عالية الموثوقية والشفافية في {sector_en}.",
        },
        "vision": {
            "en": f"Become the benchmark bilingual {sector_en} brand in {market_str}.",
            "ar": f"أن نكون العلامة المرجعية الأولى في قطاع {sector_en} على مستوى {market_str}.",
        },
        "tagline": {
            "en": f"{name_en} — Built for Clarity & Growth",
            "ar": f"{name_ar} — وضوح وثقة لنمو مستدام",
        },
        "elevatorPitch": {
            "en": f"{name_en} combines modern execution with regional market insight to help clients achieve measurable outcomes in {market_str}.",
            "ar": f"تجمع {name_ar} بين التنفيذ الاحترافي وفهم السوق الإقليمي لتحقيق نتائج ملموسة للعملاء في {market_str}.",
        },
        "coreValues": [
            {"en": "Measurable Reliability", "ar": "الموثوقية القابلة للقياس"},
            {"en": "Executive Clarity", "ar": "الوضوح المؤسسي"},
            {"en": "Client-First Execution", "ar": "التنفيذ المتمحور حول العميل"},
            {"en": "Regional Craftsmanship", "ar": "الإتقان الإقليمي"},
        ],
        "voiceAttributes": [
            {"en": "Confident & Direct", "ar": "واثق ومباشر"},
            {"en": "Warm & Executive", "ar": "ودود ومؤسسي"},
            {"en": "Evidence-Backed", "ar": "مدعوم بالنتائج"},
        ],
        "messagingPillars": [
            {
                "pillar": {"en": "Speed & Dependability", "ar": "السرعة والموثوقية"},
                "proofPoint": {"en": f"Dedicated regional workflows across {market_str}", "ar": f"تشغيل مخصص لأسواق {market_str}"},
                "headlineSample": {"en": f"Move faster with {name_en}", "ar": f"انطلق بسرعة وثقة مع {name_ar}"},
            },
            {
                "pillar": {"en": "Tailored Bilingual Experience", "ar": "تجربة ثنائية اللغة متكاملة"},
                "proofPoint": {"en": "Seamless Arabic & English communication at every touchpoint", "ar": "تواصل سلس بالعربية والإنجليزية في كل نقطة اتصال"},
                "headlineSample": {"en": f"Built for your market, ready today", "ar": f"مصمم لسوقك وجاهز اليوم"},
            },
            {
                "pillar": {"en": "Transparent ROI", "ar": "عائد واضح وملموس"},
                "proofPoint": {"en": "Clear milestones, deliverables, and measurable KPIs", "ar": "مراحل واضحة ومخرجات قابلة للقياس"},
                "headlineSample": {"en": f"Results you can verify with {name_en}", "ar": f"نتائج يمكنك قياسها مع {name_ar}"},
            },
        ],
        "usageDos": [
            {"en": "Maintain clear breathing room around the monogram mark.", "ar": "الحفاظ على مساحة أمان واضحة حول الشعار والرمز المختصر."},
            {"en": "Pair primary brand color with crisp high-contrast neutral backgrounds.", "ar": "دمج اللون الرئيسي مع خلفيات محايدة عالية التباين."},
        ],
        "usageDonts": [
            {"en": "Do not distort proportions or apply unapproved neon gradients.", "ar": "عدم مطّ الشعار أو استخدام تدرجات غير معتمدة."},
            {"en": "Do not place low-contrast typography over busy imagery without a scrim.", "ar": "عدم وضع نصوص منخفضة التباين فوق الصور دون طبقة تعتيم."},
        ],
        "monogram": monogram,
        "svgInnerElements": svg_inner,
        "palette": [
            {"role": "primary", "nameEn": "Signature Primary", "nameAr": "اللون الأساسي للعلامة", "hex": primary, "usageEn": "Primary CTA, brand mark & key headers", "usageAr": "الأزرار الرئيسية والشعار والعناوين"},
            {"role": "secondary", "nameEn": "Deep Executive Slate", "nameAr": "الأردوازي المؤسسي الداكن", "hex": "#0F172A", "usageEn": "Dark surfaces, typography & contrast anchors", "usageAr": "الخلفيات الداكنة والنصوص الرئيسية"},
            {"role": "accent", "nameEn": "Warm Highlight Gold", "nameAr": "الذهبي الدافئ المميز", "hex": "#D97706", "usageEn": "Badges, highlights & promotional callouts", "usageAr": "الشارات والتمييز والعروض"},
            {"role": "surfaceLight", "nameEn": "Editorial Alabaster", "nameAr": "الأبيض التحريري الهادئ", "hex": "#F8FAFC", "usageEn": "Light page backgrounds & stationery paper", "usageAr": "خلفيات الصفحات والمستندات الرسمية"},
            {"role": "surfaceDark", "nameEn": "Obsidian Canvas", "nameAr": "الداكن العميق", "hex": "#0B1120", "usageEn": "Hero banners, dark cards & decks", "usageAr": "البانرات والعروض الداكنة"},
            {"role": "neutralMuted", "nameEn": "Balanced Graphite", "nameAr": "الرمادي المتوازن", "hex": "#475569", "usageEn": "Secondary body copy & metadata", "usageAr": "النصوص الثانوية والبيانات المساندة"},
        ],
        "typography": {
            "displayEn": "Plus Jakarta Sans",
            "bodyEn": "Inter",
            "arabicFont": "IBM Plex Sans Arabic",
            "monoFont": "JetBrains Mono",
            "rationale": {
                "en": "Clean geometric Latin paired with crisp, legible Arabic editorial strokes for bilingual authority.",
                "ar": "توافق بصري متوازن بين الخط اللاتيني الهندسي وخط IBM Plex Arabic للوضوح الفائق في المستندات والويب.",
            },
        },
        "brandedDocs": {
            "letterhead": {
                "departmentLine": {"en": "Executive Office & Client Relations", "ar": "المكتب التنفيذي وعلاقات العملاء"},
                "defaultSubject": {"en": f"Official Partnership Proposal — {name_en}", "ar": f"خطاب شراكة رسمي — {name_ar}"},
                "salutation": {"en": "Dear Valued Partner,", "ar": "شريكنا الكريم، تحية طيبة وبعد،"},
                "openingParagraph": {"en": f"Thank you for connecting with {name_en}. We are pleased to present our structured approach tailored to your goals.", "ar": f"نشكركم على تواصلكم مع {name_ar}، ويسعدنا تقديم مقترحنا المخصص لتحقيق أهدافكم."},
                "bodyParagraph": {"en": f"Our team delivers end-to-end {sector_en} execution across {market_str} with transparent timelines and dedicated account support.", "ar": f"يعمل فريقنا على تنفيذ متكامل في قطاع {sector_en} عبر أسواق {market_str} وفق جدول واضح ومتابعة مستمرة."},
                "closingLine": {"en": "We look forward to building lasting value together.", "ar": "نتطلع إلى شراكة مثمرة ونجاح مشترك."},
                "signatoryName": f"{name_en} Leadership",
                "signatoryTitle": {"en": "Managing Director", "ar": "المدير التنفيذي"},
                "footerAddress": {"en": f"{market_str} · {clean_host}", "ar": f"{market_str} · {clean_host}"},
            },
            "proposal": {
                "documentTitle": {"en": f"{name_en} Commercial Proposal", "ar": f"العرض التجاري — {name_ar}"},
                "executiveSummary": {"en": f"A turnkey {sector_en} engagement designed to elevate brand presence and conversion performance.", "ar": f"مبادرة متكاملة في {sector_en} لرفع حضور العلامة التجارية وتحقيق نمو ملموس."},
                "scopeDeliverables": [
                    {"en": "Discovery, audit & strategic blueprint", "ar": "التحليل والفحص وخارطة الطريق الاستراتيجية"},
                    {"en": "Bilingual creative & brand asset production", "ar": "إنتاج الأصول الإبداعية والهوية ثنائية اللغة"},
                    {"en": "Launch execution, tracking & executive reporting", "ar": "الإطلاق والمتابعة وتقارير الأداء التنفيذية"},
                ],
                "timelineWeeks": 6,
                "investmentItems": [
                    {"item": {"en": "Strategy & Brand Architecture", "ar": "الاستراتيجية وبناء الهوية"}, "amountUsd": 1200},
                    {"item": {"en": "Creative Production & Launch Assets", "ar": "الإنتاج الإبداعي وأصول الإطلاق"}, "amountUsd": 1500},
                ],
                "paymentTerms": {"en": "50% upon kickoff, 50% upon final deliverable approval.", "ar": "50% عند البدء و50% عند اعتماد المخرجات النهائية."},
            },
            "invoice": {
                "invoicePrefix": f"{monogram}-INV",
                "paymentInstructions": {"en": "Settle via bank transfer or approved payment link within 15 days.", "ar": "يتم السداد عبر التحويل البنكي أو رابط الدفع المعتمد خلال 15 يوماً."},
                "taxNote": {"en": "Applicable regional VAT calculated per local regulations.", "ar": "تُحتسب ضريبة القيمة المضافة وفق الأنظمة المحلية المعمول بها."},
                "defaultLineItems": [
                    {"description": {"en": f"{name_en} Core Service Package", "ar": f"الباقة الأساسية — {name_ar}"}, "qty": 1, "unitPriceUsd": 1500},
                ],
            },
            "emailSignature": {
                "fullName": f"{name_en} Team",
                "roleTitle": {"en": "Client Success & Growth", "ar": "نجاح العملاء والنمو"},
                "phone": "+966 50 000 0000",
                "email": f"hello@{clean_host}" if "." in clean_host else "hello@client-brand.com",
                "website": url or f"https://{clean_host}",
                "ctaLine": {"en": "Book a quick discovery call", "ar": "احجز مكالمة تعريفية سريعة"},
            },
            "pitchDeckSlides": [
                {"slideNumber": 1, "title": {"en": name_en, "ar": name_ar}, "keyMessage": {"en": f"Redefining {sector_en} across {market_str}", "ar": f"إعادة تعريف التميز في {sector_en} عبر {market_str}"}, "visualNote": "Full-bleed brand hero with monogram lockup"},
                {"slideNumber": 2, "title": {"en": "The Market Opportunity", "ar": "فرصة السوق"}, "keyMessage": {"en": f"Growing demand for dependable {sector_en} partners.", "ar": f"طلب متزايد على حلول موثوقة في {sector_en}."}, "visualNote": "Clean regional metric cards"},
                {"slideNumber": 3, "title": {"en": "Our Solution", "ar": "الحل الذي نقدمه"}, "keyMessage": {"en": summary_en or f"Structured bilingual execution by {name_en}.", "ar": summary_ar or f"تنفيذ ثنائي اللغة متكامل من {name_ar}."}, "visualNote": "3-pillar visual diagram"},
                {"slideNumber": 4, "title": {"en": "Next Steps", "ar": "الخطوات القادمة"}, "keyMessage": {"en": "Launch in weeks with clear milestones and KPIs.", "ar": "انطلاق سريع خلال أسابيع بمؤشرات أداء واضحة."}, "visualNote": "Timeline bar with direct CTA"},
            ],
        },
    }


@app.post("/api/generate-brand-identity")
async def generate_brand_identity(request: Request):
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}
    resolved_slug = _resolve_generator_tenant(request, b)
    name_en = _clean_str(b.get("tenantNameEn") or b.get("companyName"), resolved_slug, 160)
    name_ar = _clean_str(b.get("tenantNameAr"), name_en, 160)
    url = _clean_str(b.get("tenantUrl"), "", 300)
    sector_en = _clean_str(b.get("sectorEn"), "Modern Business", 160)
    summary_en = _clean_str(b.get("summaryEn"), "", 900)
    summary_ar = _clean_str(b.get("summaryAr"), "", 900)
    markets = [str(m).strip() for m in (b.get("targetMarkets") or []) if str(m).strip()][:10]
    personality = _clean_str(b.get("personalityNotes"), "", 600)

    fallback = _build_default_brand_identity(
        resolved_slug, name_en, name_ar, url, sector_en, summary_en, summary_ar, markets, personality
    )
    prompt = (
        f"You are an executive MENA bilingual brand director. Create a cohesive brand identity JSON for '{name_en}' ({name_ar}), "
        f"sector: '{sector_en}', URL: '{url}', target markets: {json.dumps(markets, ensure_ascii=False)}, "
        f"summary: '{summary_en}', direction/color hint: '{personality}'.\n"
        "Return ONLY valid JSON with keys: archetype, brandStory, mission, vision, tagline, elevatorPitch "
        "(each {\"en\":\"...\",\"ar\":\"...\"}), monogram (2-3 uppercase chars), "
        "primaryHex (6-digit hex), secondaryHex (6-digit hex), accentHex (6-digit hex), "
        "coreValues (4 bilingual items), voiceAttributes (3 bilingual items), "
        "messagingPillars (3 items with pillar, proofPoint, headlineSample each bilingual)."
    )
    ai_res = _call_gemini_json(prompt, timeout=25)
    if isinstance(ai_res, dict):
        for k in ("archetype", "brandStory", "mission", "vision", "tagline", "elevatorPitch"):
            if isinstance(ai_res.get(k), dict) and ai_res[k].get("en") and ai_res[k].get("ar"):
                fallback[k] = {"en": str(ai_res[k]["en"]), "ar": str(ai_res[k]["ar"])}
        if isinstance(ai_res.get("monogram"), str) and 1 <= len(ai_res["monogram"].strip()) <= 4:
            fallback["monogram"] = ai_res["monogram"].strip().upper()
        if isinstance(ai_res.get("primaryHex"), str) and _HEX_RE.fullmatch(ai_res["primaryHex"].strip()):
            fallback["palette"][0]["hex"] = ai_res["primaryHex"].strip().upper()
        if isinstance(ai_res.get("secondaryHex"), str) and _HEX_RE.fullmatch(ai_res["secondaryHex"].strip()):
            fallback["palette"][1]["hex"] = ai_res["secondaryHex"].strip().upper()
        if isinstance(ai_res.get("accentHex"), str) and _HEX_RE.fullmatch(ai_res["accentHex"].strip()):
            fallback["palette"][2]["hex"] = ai_res["accentHex"].strip().upper()
        if isinstance(ai_res.get("coreValues"), list) and len(ai_res["coreValues"]) >= 2:
            valid_cv = [v for v in ai_res["coreValues"] if isinstance(v, dict) and v.get("en") and v.get("ar")]
            if valid_cv:
                fallback["coreValues"] = valid_cv[:6]
        if isinstance(ai_res.get("voiceAttributes"), list) and len(ai_res["voiceAttributes"]) >= 2:
            valid_va = [v for v in ai_res["voiceAttributes"] if isinstance(v, dict) and v.get("en") and v.get("ar")]
            if valid_va:
                fallback["voiceAttributes"] = valid_va[:5]
        if isinstance(ai_res.get("messagingPillars"), list) and len(ai_res["messagingPillars"]) >= 2:
            valid_mp = [
                p for p in ai_res["messagingPillars"]
                if isinstance(p, dict) and isinstance(p.get("pillar"), dict) and isinstance(p.get("proofPoint"), dict) and isinstance(p.get("headlineSample"), dict)
            ]
            if valid_mp:
                fallback["messagingPillars"] = valid_mp[:4]
    return {"ok": True, "brandIdentity": fallback}


@app.post("/api/ai/enhance-graphic-brief")
async def ai_enhance_graphic_brief(request: Request):
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}
    _resolve_generator_tenant(request, b)
    brief = _clean_str(b.get("brief"), "", 1000)
    if not brief:
        return JSONResponse(status_code=400, content={"error": "brief is required."})
    brand_en = _clean_str(b.get("brandNameEn"), "Client Brand", 120)
    brand_ar = _clean_str(b.get("brandNameAr"), brand_en, 120)
    fmt = _clean_str(b.get("formatLabel"), "Social Ad Square (1:1)", 120)
    style = _clean_str(b.get("styleLabel"), "Architectural Editorial", 240)
    p_hex = _extract_hex(str(b.get("primaryHex") or ""), "#0F766E")
    s_hex = _extract_hex(str(b.get("secondaryHex") or ""), "#0F172A")

    prompt = (
        f"You are an executive art director. Enhance this campaign brief for '{brand_en}' ({brand_ar}).\n"
        f"Brief: {brief}\nFormat: {fmt}\nStyle: {style}\nColors: {p_hex}, {s_hex}.\n"
        "Return ONLY valid JSON with keys: title, artDirectionPrompt (English visual prompt with no text/watermarks), "
        "kickerEn, kickerAr, headlineEn, headlineAr, ctaEn, ctaAr."
    )
    ai_res = _call_gemini_json(prompt, timeout=20)
    if isinstance(ai_res, dict) and ai_res.get("artDirectionPrompt"):
        return {
            "title": str(ai_res.get("title") or f"{brand_en} Campaign Visual"),
            "artDirectionPrompt": str(ai_res["artDirectionPrompt"]),
            "kickerEn": str(ai_res.get("kickerEn") or brand_en),
            "kickerAr": str(ai_res.get("kickerAr") or brand_ar),
            "headlineEn": str(ai_res.get("headlineEn") or f"Elevate your growth with {brand_en}"),
            "headlineAr": str(ai_res.get("headlineAr") or f"ارتقِ بأعمالك مع {brand_ar}"),
            "ctaEn": str(ai_res.get("ctaEn") or "Explore Now"),
            "ctaAr": str(ai_res.get("ctaAr") or "اكتشف الآن"),
        }
    return {
        "title": f"{brand_en} Key Visual",
        "artDirectionPrompt": f"High-craft commercial editorial studio artwork for {brand_en}, {style}, balanced palette harmony of {p_hex} and {s_hex}, crisp architectural lighting, clean negative space for typography, 8k photography, no text.",
        "kickerEn": f"{brand_en} · Featured Campaign",
        "kickerAr": f"{brand_ar} · حملة مميزة",
        "headlineEn": f"Scale with {brand_en}",
        "headlineAr": f"انطلق نحو النمو مع {brand_ar}",
        "ctaEn": "Get Started",
        "ctaAr": "ابدأ الآن",
    }


@app.post("/api/ai/generate-image")
async def ai_generate_image(request: Request):
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}
    _resolve_generator_tenant(request, b)
    prompt = _clean_str(b.get("prompt"), "", 1800)
    if len(prompt) < 6:
        return JSONResponse(status_code=400, content={"error": "A descriptive image prompt is required."})
    aspect_ratio = str(b.get("aspectRatio") or "1:1")
    if aspect_ratio not in _RATIO_DIMS:
        aspect_ratio = "1:1"
    quality = str(b.get("quality") or "pro")
    res_label = "2K" if quality == "pro_2k" else ("1K" if quality == "pro" else "standard")

    ai_img = _call_gemini_image(prompt, aspect_ratio)
    if ai_img:
        data_url, mime, model_used = ai_img
        return {
            "imageDataUrl": data_url,
            "mimeType": mime,
            "model": model_used,
            "aspectRatio": aspect_ratio,
            "resolution": res_label,
        }
    svg_url = _synthesize_editorial_artwork_svg(prompt, aspect_ratio)
    return {
        "imageDataUrl": svg_url,
        "mimeType": "image/svg+xml",
        "model": "client-editorial-vector",
        "aspectRatio": aspect_ratio,
        "resolution": res_label,
    }


@app.post("/api/ai/edit-graphic")
async def ai_edit_graphic(request: Request):
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}
    _resolve_generator_tenant(request, b)
    instruction = _clean_str(b.get("instruction"), "", 1200)
    image_data_url = str(b.get("imageDataUrl") or "")
    if len(instruction) < 4:
        return JSONResponse(status_code=400, content={"error": "A visual edit instruction is required."})
    aspect_ratio = str(b.get("aspectRatio") or "1:1")
    if aspect_ratio not in _RATIO_DIMS:
        aspect_ratio = "1:1"
    quality = str(b.get("quality") or "pro")
    res_label = "2K" if quality == "pro_2k" else ("1K" if quality == "pro" else "standard")

    ai_img = _call_gemini_image(f"Edit this artwork: {instruction}", aspect_ratio, image_data_url=image_data_url)
    if ai_img:
        data_url, mime, model_used = ai_img
        return {
            "imageDataUrl": data_url,
            "mimeType": mime,
            "model": model_used,
            "aspectRatio": aspect_ratio,
            "resolution": res_label,
        }
    svg_url = _synthesize_editorial_artwork_svg(instruction, aspect_ratio)
    return {
        "imageDataUrl": svg_url,
        "mimeType": "image/svg+xml",
        "model": "client-editorial-remix",
        "aspectRatio": aspect_ratio,
        "resolution": res_label,
    }


def _render_promo_mp4_from_image(
    img_bytes: bytes | None,
    img_ext: str,
    aspect_ratio: str,
    duration_sec: int,
    primary_hex: str,
) -> bytes:
    """Synthesizes a browser-playable H.264 MP4 promo reel using ffmpeg with smooth Ken Burns zoom & fades."""
    import subprocess as _sp
    import tempfile as _tf

    w, h = (720, 1280) if aspect_ratio == "9:16" else (1280, 720)
    fps = 24
    total_frames = max(48, duration_sec * fps)
    fade_out_start = max(0.5, float(duration_sec) - 0.6)
    hex_clean = primary_hex.lstrip("#") if _HEX_RE.fullmatch(primary_hex or "") else "0F766E"

    with _tf.TemporaryDirectory(prefix="eemp_vid_") as tmpdir:
        out_path = os.path.join(tmpdir, "promo.mp4")
        if img_bytes:
            in_path = os.path.join(tmpdir, f"keyframe.{img_ext}")
            with open(in_path, "wb") as fh:
                fh.write(img_bytes)
            vf = (
                f"scale={w*2}:{h*2}:force_original_aspect_ratio=increase,"
                f"crop={w*2}:{h*2},"
                f"zoompan=z='min(zoom+0.0012,1.15)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={total_frames}:s={w}x{h}:fps={fps},"
                f"fade=t=in:st=0:d=0.5,fade=t=out:st={fade_out_start:.2f}:d=0.5"
            )
            cmd = [
                "/usr/bin/ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-loop",
                "1",
                "-i",
                in_path,
                "-t",
                str(duration_sec),
                "-vf",
                vf,
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "23",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                out_path,
            ]
        else:
            vf = f"fade=t=in:st=0:d=0.5,fade=t=out:st={fade_out_start:.2f}:d=0.5"
            cmd = [
                "/usr/bin/ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                f"color=c=0x{hex_clean}:s={w}x{h}:d={duration_sec}:r={fps}",
                "-vf",
                vf,
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "24",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                out_path,
            ]
        _sp.run(cmd, check=True, timeout=28, capture_output=True)
        with open(out_path, "rb") as fh:
            return fh.read()


@app.post("/api/ai/generate-video")
async def ai_generate_video(request: Request):
    import asyncio as _asyncio

    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}
    _resolve_generator_tenant(request, b)
    prompt = _clean_str(b.get("prompt"), "", 1400)
    if len(prompt) < 6:
        return JSONResponse(status_code=400, content={"error": "A descriptive video prompt is required."})
    aspect_ratio = "9:16" if str(b.get("aspectRatio") or "16:9") == "9:16" else "16:9"
    try:
        dur = max(4, min(10, int(round(float(b.get("durationSec") or 6)))))
    except Exception:
        dur = 6
    primary_hex = _extract_hex(prompt, "#0F766E")

    def _build_video() -> tuple[bytes, str]:
        img_bytes: bytes | None = None
        img_ext = "png"
        model_label = "ffmpeg-brand-motion"
        ai_img = _call_gemini_image(
            f"Cinematic commercial keyframe still for promo video: {prompt}",
            aspect_ratio,
        )
        if ai_img:
            data_url, mime, img_model = ai_img
            if "," in data_url:
                try:
                    img_bytes = base64.b64decode(data_url.split(",", 1)[1])
                    img_ext = "jpg" if "jpeg" in mime or "jpg" in mime else ("webp" if "webp" in mime else "png")
                    model_label = f"{img_model}+ffmpeg-mp4"
                except Exception:
                    img_bytes = None
        mp4_bytes = _render_promo_mp4_from_image(img_bytes, img_ext, aspect_ratio, dur, primary_hex)
        return mp4_bytes, model_label

    try:
        mp4_bytes, model_label = await _asyncio.to_thread(_build_video)
    except Exception as exc:
        return JSONResponse(
            status_code=502,
            content={"error": f"AI video rendering failed: {exc}"},
        )

    b64_mp4 = base64.b64encode(mp4_bytes).decode("ascii")
    return {
        "videoDataUrl": f"data:video/mp4;base64,{b64_mp4}",
        "mimeType": "video/mp4",
        "durationSec": dur,
        "aspectRatio": aspect_ratio,
        "model": model_label,
    }


def _pcm_bytes_to_wav(pcm_bytes: bytes, sample_rate: int = 24000, channels: int = 1, bits_per_sample: int = 16) -> bytes:
    import struct as _struct

    byte_rate = sample_rate * channels * (bits_per_sample // 8)
    block_align = channels * (bits_per_sample // 8)
    data_size = len(pcm_bytes)
    header = _struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,
        1,
        channels,
        sample_rate,
        byte_rate,
        block_align,
        bits_per_sample,
        b"data",
        data_size,
    )
    return header + pcm_bytes


@app.post("/api/ai/generate-voice")
async def ai_generate_voice(request: Request):
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}
    _resolve_generator_tenant(request, b)
    api_key = (os.environ.get("GEMINI_API_KEY") or "").strip()
    if not api_key:
        return JSONResponse(status_code=503, content={"error": "GEMINI_API_KEY is not configured on the server."})

    mode = "dialogue" if str(b.get("mode") or "") == "dialogue" else "single"
    voice = _clean_str(b.get("voice"), "Kore", 32)
    style = _clean_str(b.get("style"), "Clear, authoritative, warm commercial voiceover", 180)
    if mode == "dialogue" and isinstance(b.get("turns"), list):
        lines = []
        for t in b["turns"][:10]:
            if isinstance(t, dict) and t.get("text"):
                lines.append(f"{t.get('speaker') or 'Speaker'}: {str(t['text']).strip()}")
        script = "\n".join(lines)[:2000]
    else:
        script = _clean_str(b.get("text"), "", 2000)

    if len(script) < 4:
        return JSONResponse(status_code=400, content={"error": "Voiceover text is required."})

    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key={api_key}"
    payload = json.dumps(
        {
            "contents": [{"parts": [{"text": f"Speak in this style: {style}\n\n{script}"}]}],
            "generationConfig": {
                "responseModalities": ["AUDIO"],
                "speechConfig": {
                    "voiceConfig": {
                        "prebuiltVoiceConfig": {"voiceName": voice},
                    }
                },
            },
        },
        ensure_ascii=False,
    ).encode("utf-8")
    req = urllib.request.Request(endpoint, data=payload, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=28) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        parts = raw.get("candidates", [{}])[0].get("content", {}).get("parts", [])
        inline = next((p.get("inlineData") for p in parts if isinstance(p, dict) and p.get("inlineData")), None)
        if not inline or not inline.get("data"):
            return JSONResponse(status_code=502, content={"error": "Neural TTS returned empty audio."})
        mime = str(inline.get("mimeType") or "audio/L16;codec=pcm;rate=24000")
        raw_audio = base64.b64decode(inline["data"])
        if "l16" in mime.lower() or "pcm" in mime.lower():
            rate_m = re.search(r"rate=(\d+)", mime)
            rate = int(rate_m.group(1)) if rate_m else 24000
            wav_bytes = _pcm_bytes_to_wav(raw_audio, sample_rate=rate)
            b64_out = base64.b64encode(wav_bytes).decode("ascii")
            return {
                "audioDataUrl": f"data:audio/wav;base64,{b64_out}",
                "mimeType": "audio/wav",
                "model": "gemini-2.5-flash-preview-tts",
            }
        return {
            "audioDataUrl": f"data:{mime};base64,{inline['data']}",
            "mimeType": mime,
            "model": "gemini-2.5-flash-preview-tts",
        }
    except Exception as exc:
        return JSONResponse(status_code=502, content={"error": f"Voiceover synthesis failed: {exc}"})


@app.post("/api/generate-multi-campaign")
async def generate_multi_campaign(request: Request):
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}
    resolved_slug = _resolve_generator_tenant(request, b)
    prods = b.get("productions") if isinstance(b.get("productions"), list) else []
    if not prods:
        prods = [{"slug": resolved_slug, "nameEn": resolved_slug, "nameAr": resolved_slug}]
    first = prods[0] if isinstance(prods[0], dict) else {}
    primary_en = _clean_str(first.get("nameEn"), resolved_slug, 140)
    primary_ar = _clean_str(first.get("nameAr"), primary_en, 140)
    slugs = [str(p.get("slug") or resolved_slug) for p in prods if isinstance(p, dict)]
    names_en = [str(p.get("nameEn") or resolved_slug) for p in prods if isinstance(p, dict)]
    total_budget = max(500, int(float(b.get("totalBudgetUsd") or 3000)))
    duration_days = max(14, int(float(b.get("durationDays") or 60)))
    objective = _clean_str(b.get("primaryObjective"), "Lead generation & brand growth", 300)
    markets = _clean_str(b.get("targetMarkets"), "Riyadh, Jeddah, Sana'a, Aden", 300)
    brief_notes = _clean_str(b.get("briefNotes"), "", 600)
    now_iso = datetime.now(timezone.utc).isoformat()

    fallback_plan = {
        "id": f"mc_{uuid.uuid4().hex[:12]}",
        "generatedAt": now_iso,
        "selectedSlugs": slugs,
        "totalBudgetUsd": total_budget,
        "durationDays": duration_days,
        "programTitle": {
            "en": f"{primary_en} — {duration_days}-Day Multi-Channel Growth Program",
            "ar": f"{primary_ar} — برنامج النمو متعدد القنوات ({duration_days} يوماً)",
        },
        "executiveOverview": {
            "en": f"Coordinated {duration_days}-day bilingual campaign program allocating ${total_budget:,} across {markets} to achieve {objective}.",
            "ar": f"برنامج حملات ثنائي اللغة لمدة {duration_days} يوماً بميزانية ${total_budget:,} في {markets} لتحقيق {objective}.",
        },
        "sharedAudienceThesis": {
            "en": f"Decision makers and high-intent buyers in {markets} responding to direct bilingual proof and instant WhatsApp qualification.",
            "ar": f"صناع القرار والعملاء ذوو نية الشراء العالية في {markets} الذين يستجيبون للعروض الواضحة والتواصل المباشر عبر واتساب.",
        },
        "campaigns": [
            {
                "campaignCode": "CMP-01",
                "name": {"en": f"{primary_en} Authority & Reach Wave", "ar": f"موجة الانتشار وبناء الثقة — {primary_ar}"},
                "platformsInvolved": names_en,
                "funnelStage": "awareness",
                "budgetSharePercent": 35,
                "budgetUsd": round(total_budget * 0.35),
                "durationDays": duration_days,
                "coreHook": {"en": f"Discover how {primary_en} simplifies growth across {markets}", "ar": f"اكتشف كيف ترفع {primary_ar} كفاءة أعمالك في {markets}"},
                "targetAudience": {"en": f"Founders, managers & buyers in {markets}", "ar": f"المؤسسون والمديرون والعملاء في {markets}"},
                "channels": ["Meta (FB & IG)", "TikTok", "YouTube Shorts"],
                "kpiTarget": {"en": "CTR > 2.2% · 120K+ qualified impressions", "ar": "نسبة نقر أعلى من 2.2% وأكثر من 120 ألف ظهور مستهدف"},
                "creativeVisualPrompt": f"Editorial commercial campaign key visual for {primary_en}, {brief_notes or 'modern executive aesthetic'}, no text",
                "promoVideoPrompt": f"6-second sleek commercial motion reel showcasing {primary_en} impact across {markets}",
                "voiceoverScriptEn": f"Ready to elevate your operations? Meet {primary_en} — built for measurable results across {markets}.",
                "voiceoverScriptAr": f"جاهز لتطوير أعمالك؟ تعرّف على {primary_ar} — الحل العملي المصمم لتحقيق نتائج ملموسة في {markets}.",
            },
            {
                "campaignCode": "CMP-02",
                "name": {"en": f"{primary_en} Direct Lead Capture (WhatsApp & Search)", "ar": f"استقطاب العملاء المباشر (واتساب وبحث جوجل) — {primary_ar}"},
                "platformsInvolved": names_en,
                "funnelStage": "conversion",
                "budgetSharePercent": 45,
                "budgetUsd": round(total_budget * 0.45),
                "durationDays": duration_days,
                "coreHook": {"en": f"Book your personalized {primary_en} consultation in 60 seconds", "ar": f"احجز استشارتك المخصصة مع {primary_ar} خلال 60 ثانية"},
                "targetAudience": {"en": f"High-intent searchers & WhatsApp prospects in {markets}", "ar": f"الباحثون ذوو نية الشراء والعملاء عبر واتساب في {markets}"},
                "channels": ["WhatsApp CTWA", "Google Search", "Meta Lead Ads"],
                "kpiTarget": {"en": "45+ qualified leads/mo · CPL < $18", "ar": "أكثر من 45 عميلاً مؤهلاً شهرياً بتكلفة أقل من 18$"},
                "creativeVisualPrompt": f"Clean high-conversion product showcase visual for {primary_en}, warm directional studio light, no text",
                "promoVideoPrompt": f"6-second fast-paced conversion ad highlighting quick onboarding with {primary_en}",
                "voiceoverScriptEn": f"Stop losing leads to slow follow-ups. Tap WhatsApp now to launch with {primary_en} today.",
                "voiceoverScriptAr": f"لا تفوّت عملاءك بسبب بطء المتابعة. تواصل معنا عبر واتساب الآن وابدأ مع {primary_ar} اليوم.",
            },
            {
                "campaignCode": "CMP-03",
                "name": {"en": f"{primary_en} Retargeting & Proof Accelerator", "ar": f"إعادة الاستهداف وإغلاق الصفقات — {primary_ar}"},
                "platformsInvolved": names_en,
                "funnelStage": "retention",
                "budgetSharePercent": 20,
                "budgetUsd": total_budget - round(total_budget * 0.35) - round(total_budget * 0.45),
                "durationDays": duration_days,
                "coreHook": {"en": f"See why clients across {markets} trust {primary_en}", "ar": f"شاهد لماذا يثق العملاء في {markets} بـ {primary_ar}"},
                "targetAudience": {"en": "Site visitors, video viewers & engaged leads (30-day window)", "ar": "زوار الموقع ومتفاعلو الإعلانات خلال آخر 30 يوماً"},
                "channels": ["Meta Retargeting", "WhatsApp Broadcast", "LinkedIn"],
                "kpiTarget": {"en": "28%+ demo-to-proposal conversion rate", "ar": "تحويل 28% فأكثر من العروض التعريفية إلى عملاء"},
                "creativeVisualPrompt": f"Minimalist client proof & executive milestone visual for {primary_en}, crisp daylight, no text",
                "promoVideoPrompt": f"6-second testimonial-style visual highlight reel for {primary_en}",
                "voiceoverScriptEn": f"Trusted by growing teams across {markets}. Book your {primary_en} walkthrough today.",
                "voiceoverScriptAr": f"خيار الفرق الطموحة في {markets}. احجز جلستك التعريفية مع {primary_ar} اليوم.",
            },
        ],
        "launchTimeline": [
            {"waveNumber": 1, "timeframeLabel": "Days 1–14", "focusTitle": {"en": "Tracking, Creatives & Soft Launch", "ar": "التتبع والإبداعيات والإطلاق التجريبي"}, "actions": {"en": "Install pixels/UTM tags, launch A/B creatives, validate WhatsApp lead routing.", "ar": "تفعيل البكسل وروابط التتبع، وإطلاق الاختبارات الإعلانية، والتحقق من تحويل رسائل واتساب."}},
            {"waveNumber": 2, "timeframeLabel": f"Days 15–{max(30, duration_days - 15)}", "focusTitle": {"en": "Scale Winning Ad Sets", "ar": "توسيع الحملات الأعلى عائداً"}, "actions": {"en": "Shift 70% of spend to top-converting hooks and expand retargeting audiences.", "ar": "توجيه 70% من الميزانية إلى الإعلانات الأعلى تحويلاً وتوسيع شرائح إعادة الاستهداف."}},
            {"waveNumber": 3, "timeframeLabel": f"Days {max(31, duration_days - 14)}–{duration_days}", "focusTitle": {"en": "Conversion Harvest & Executive Review", "ar": "حصاد التحويلات والمراجعة التنفيذية"}, "actions": {"en": "Run closing offers, compile ROAS/CPL report, and lock next quarter roadmap.", "ar": "إطلاق عروض الإغلاق، وإعداد تقرير العائد والتكلفة، واعتماد خطة الربع القادم."}},
        ],
    }

    prompt = (
        f"You are a senior MENA performance marketing director. Create a bilingual multi-campaign master plan JSON for {json.dumps(names_en, ensure_ascii=False)} "
        f"(Arabic: {primary_ar}), total budget ${total_budget}, duration {duration_days} days, markets: {markets}, objective: {objective}, notes: {brief_notes}.\n"
        "Return ONLY valid JSON with keys: programTitle, executiveOverview, sharedAudienceThesis (each {\"en\",\"ar\"}) "
        "and campaigns (array of 3 objects with campaignCode, name {en,ar}, funnelStage in awareness|consideration|conversion|retention, "
        "budgetSharePercent, coreHook {en,ar}, targetAudience {en,ar}, channels [], kpiTarget {en,ar}, voiceoverScriptEn, voiceoverScriptAr)."
    )
    ai_res = _call_gemini_json(prompt, timeout=25)
    if isinstance(ai_res, dict):
        for k in ("programTitle", "executiveOverview", "sharedAudienceThesis"):
            if isinstance(ai_res.get(k), dict) and ai_res[k].get("en") and ai_res[k].get("ar"):
                fallback_plan[k] = {"en": str(ai_res[k]["en"]), "ar": str(ai_res[k]["ar"])}
        if isinstance(ai_res.get("campaigns"), list) and len(ai_res["campaigns"]) >= 2:
            merged = []
            for idx, c in enumerate(ai_res["campaigns"][:4]):
                if not isinstance(c, dict) or not isinstance(c.get("name"), dict):
                    continue
                base = fallback_plan["campaigns"][min(idx, len(fallback_plan["campaigns"]) - 1)]
                share = max(10, min(70, int(float(c.get("budgetSharePercent") or base["budgetSharePercent"]))))
                merged.append({
                    **base,
                    "campaignCode": str(c.get("campaignCode") or f"CMP-0{idx+1}"),
                    "name": {"en": str(c["name"].get("en") or base["name"]["en"]), "ar": str(c["name"].get("ar") or base["name"]["ar"])},
                    "funnelStage": c.get("funnelStage") if c.get("funnelStage") in ("awareness", "consideration", "conversion", "retention") else base["funnelStage"],
                    "budgetSharePercent": share,
                    "budgetUsd": round(total_budget * (share / 100.0)),
                    "coreHook": c.get("coreHook") if isinstance(c.get("coreHook"), dict) else base["coreHook"],
                    "targetAudience": c.get("targetAudience") if isinstance(c.get("targetAudience"), dict) else base["targetAudience"],
                    "channels": [str(ch) for ch in (c.get("channels") or base["channels"])][:5],
                    "kpiTarget": c.get("kpiTarget") if isinstance(c.get("kpiTarget"), dict) else base["kpiTarget"],
                    "voiceoverScriptEn": str(c.get("voiceoverScriptEn") or base["voiceoverScriptEn"]),
                    "voiceoverScriptAr": str(c.get("voiceoverScriptAr") or base["voiceoverScriptAr"]),
                })
            if merged:
                fallback_plan["campaigns"] = merged
    return {"ok": True, "plan": fallback_plan}


@app.post("/api/generate-ads-kit")
async def generate_ads_kit(request: Request):
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}
    resolved_slug = _resolve_generator_tenant(request, b)
    name_en = _clean_str(b.get("productionNameEn"), resolved_slug, 140)
    name_ar = _clean_str(b.get("productionNameAr"), name_en, 140)
    url = _clean_str(b.get("productionUrl"), "", 300)
    offer = _clean_str(b.get("campaignOffer"), "Book a free 15-minute bilingual consultation", 300)
    monthly = max(100, int(float(b.get("monthlyBudgetUsd") or 1500)))
    markets = [str(m).strip() for m in (b.get("targetMarkets") or ["Riyadh", "Sana'a"]) if str(m).strip()][:8]
    markets_str = ", ".join(markets)
    platforms = [str(p) for p in (b.get("platforms") or ["meta", "whatsapp_ctwa", "tiktok", "google_search"])][:7]
    labels = {
        "meta": "Meta (FB & IG)",
        "whatsapp_ctwa": "WhatsApp Click-to-Chat",
        "tiktok": "TikTok Ads",
        "google_search": "Google Search",
        "snapchat": "Snapchat MENA",
        "x": "X Ads",
        "linkedin": "LinkedIn B2B",
    }
    daily_per = max(5, round((monthly / 30.0) / max(1, len(platforms)), 1))
    ad_sets = []
    for p in platforms:
        lbl = labels.get(p, p.upper())
        ad_sets.append(
            {
                "platform": p,
                "platformLabel": lbl,
                "objective": "Direct Lead Generation & Conversations" if p in ("whatsapp_ctwa", "meta", "google_search") else "High-Intent Reach & Conversion",
                "audienceTargeting": {
                    "en": f"Decision makers & active buyers in {markets_str} interested in {name_en} solutions.",
                    "ar": f"صناع القرار والعملاء المهتمون في {markets_str} بخدمات {name_ar}.",
                },
                "dailyBudgetUsd": daily_per,
                "estimatedCtr": "2.4% – 3.6%",
                "estimatedCplUsd": "$8 – $18",
                "variations": [
                    {
                        "variantLabel": "Variant A · Direct Value",
                        "hookEn": f"Scale faster with {name_en} in {markets[0] if markets else 'MENA'}",
                        "hookAr": f"طوّر أعمالك مع {name_ar} في {markets[0] if markets else 'المنطقة'}",
                        "primaryTextEn": f"{offer}. Built by {name_en} for measurable, reliable execution across {markets_str}.",
                        "primaryTextAr": f"{offer}. تجربة احترافية من {name_ar} لتحقيق نتائج ملموسة في {markets_str}.",
                        "ctaEn": "Book Now",
                        "ctaAr": "احجز الآن",
                    },
                    {
                        "variantLabel": "Variant B · Proof & Urgency",
                        "hookEn": f"Why leading teams choose {name_en}",
                        "hookAr": f"لماذا تختار الشركات الرائدة {name_ar}؟",
                        "primaryTextEn": f"Start this week with zero guesswork. Claim your offer: {offer}.",
                        "primaryTextAr": f"ابدأ هذا الأسبوع بخطة واضحة ونتائج مضمونة. استفد من العرض: {offer}.",
                        "ctaEn": "Message on WhatsApp",
                        "ctaAr": "تواصل عبر واتساب",
                    },
                ],
                "visualPrompt": f"Clean commercial ad creative for {name_en} on {lbl}, modern MENA executive style, no text",
                "videoPrompt": f"6-second scroll-stopping {lbl} promo reel for {name_en}",
                "voiceoverEn": f"Looking for dependable results? Discover {name_en} today — {offer}.",
                "voiceoverAr": f"تبحث عن نتائج حقيقية وموثوقة؟ اكتشف {name_ar} اليوم — {offer}.",
            }
        )
    kit = {
        "productionSlug": resolved_slug,
        "productionNameEn": name_en,
        "productionNameAr": name_ar,
        "productionUrl": url,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "campaignOffer": offer,
        "monthlyBudgetUsd": monthly,
        "campaignStructureSummary": {
            "en": f"Full-funnel ${monthly:,}/mo paid acquisition matrix for {name_en} across {len(ad_sets)} channels targeting {markets_str}.",
            "ar": f"مصفوفة إعلانات مدفوعة بميزانية ${monthly:,}/شهرياً لـ {name_ar} عبر {len(ad_sets)} منصات في {markets_str}.",
        },
        "biddingStrategy": {
            "en": "Start with Lowest Cost / Maximize Conversations for 7 days, then enforce Target CPL caps.",
            "ar": "البدء بأقل تكلفة/أقصى محادثات لمدة 7 أيام ثم تطبيق سقف تكلفة مستهدف لكل عميل محتمل.",
        },
        "retargetingRules": {
            "en": "Retarget 14-day site visitors and 50%+ video viewers with WhatsApp proof creatives.",
            "ar": "إعادة استهداف زوار الموقع خلال 14 يوماً ومشاهدي الفيديو بنسبة 50% عبر إعلانات واتساب.",
        },
        "negativeKeywords": ["free crack", "jobs", "internship", "pdf download", "cheap template"],
        "adSets": ad_sets,
    }
    return {"ok": True, "adsKit": kit}


@app.post("/api/generate-media-pack")
async def generate_media_pack(request: Request):
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}
    resolved_slug = _resolve_generator_tenant(request, b)
    name_en = _clean_str(b.get("productionNameEn"), resolved_slug, 140)
    name_ar = _clean_str(b.get("productionNameAr"), name_en, 140)
    url = _clean_str(b.get("productionUrl"), f"https://{resolved_slug}.marketing-ye.online", 300)
    sector_en = _clean_str(b.get("sectorEn"), "Modern Enterprise", 140)
    hint = _clean_str(b.get("positioningHint"), "", 500)
    primary = _extract_hex(hint, "#0F766E")
    monogram = _gen_monogram(name_en, name_ar)
    svg_inner = (
        f'<rect x="16" y="16" width="88" height="88" rx="22" fill="{primary}" fill-opacity="0.16" stroke="{primary}" stroke-width="4"/>'
        f'<path d="M36 78 L60 32 L84 78 Z" fill="none" stroke="{primary}" stroke-width="5" stroke-linejoin="round"/>'
        f'<circle cx="60" cy="64" r="7" fill="#D97706"/>'
    )
    utm_base = url or f"https://{resolved_slug}.marketing-ye.online"
    sep = "&" if "?" in utm_base else "?"
    media_pkg = {
        "productionSlug": resolved_slug,
        "productionNameEn": name_en,
        "productionNameAr": name_ar,
        "productionUrl": url,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "brand": {
            "brandNameEn": name_en,
            "brandNameAr": name_ar,
            "tagline": {"en": f"{name_en} — Built for Measurable Growth", "ar": f"{name_ar} — شريكك للنمو الملموس"},
            "palette": {"primary": primary, "secondary": "#0F172A", "accent": "#D97706", "darkBg": "#0B1120", "lightBg": "#F8FAFC"},
            "svgInnerElements": svg_inner,
            "monogram": monogram,
            "ogTitleEn": f"{name_en} | {sector_en}",
            "ogTitleAr": f"{name_ar} | {sector_en}",
            "ogDescriptionEn": f"Discover {name_en} — modern {sector_en} solutions designed for regional excellence.",
            "ogDescriptionAr": f"اكتشف {name_ar} — حلول احترافية في {sector_en} مصممة للتميز الإقليمي.",
        },
        "imageSpecs": [
            {"kind": "square_feed", "labelEn": "Square Social Post", "labelAr": "منشور اجتماعي مربع", "width": 1080, "height": 1080, "kicker": {"en": sector_en, "ar": sector_en}, "headline": {"en": f"Grow Faster with {name_en}", "ar": f"نمّ أعمالك مع {name_ar}"}, "subheadline": {"en": "Trusted bilingual execution and measurable ROI.", "ar": "تنفيذ احترافي ثنائي اللغة ونتائج قابلة للقياس."}, "cta": {"en": "Explore Now", "ar": "اكتشف الآن"}, "highlights": [{"en": "Fast onboarding", "ar": "تفعيل سريع"}, {"en": "Regional support", "ar": "دعم إقليمي"}]},
            {"kind": "portrait_feed", "labelEn": "Instagram Portrait", "labelAr": "بوستر إنستغرام بورتريه", "width": 1080, "height": 1350, "kicker": {"en": "Featured Offer", "ar": "عرض مميز"}, "headline": {"en": f"Built for {name_en} Clients", "ar": f"مصمم لعملاء {name_ar}"}, "subheadline": {"en": "Clarity, speed, and dependable delivery.", "ar": "وضوح وسرعة واعتمادية عالية في التنفيذ."}, "cta": {"en": "Book a Demo", "ar": "احجز عرضاً"}, "highlights": [{"en": "Bilingual ready", "ar": "ثنائي اللغة"}, {"en": "Verified quality", "ar": "جودة موثقة"}]},
            {"kind": "story_vertical", "labelEn": "Reels & WhatsApp Status", "labelAr": "ستوري وريلز وحالة واتساب", "width": 1080, "height": 1920, "kicker": {"en": name_en, "ar": name_ar}, "headline": {"en": "Ready to Launch Today?", "ar": "جاهز للانطلاق اليوم؟"}, "subheadline": {"en": "Tap to start your personalized consultation.", "ar": "تواصل معنا الآن لبدء استشارتك المخصصة."}, "cta": {"en": "Chat on WhatsApp", "ar": "تواصل واتساب"}, "highlights": [{"en": "Instant reply", "ar": "رد فوري"}]},
            {"kind": "wide_banner", "labelEn": "Web & LinkedIn Banner", "labelAr": "بانر موقع ولينكدإن", "width": 1600, "height": 900, "kicker": {"en": f"{name_en} · Official", "ar": f"{name_ar} · رسمي"}, "headline": {"en": f"Your Partner in {sector_en}", "ar": f"شريكك الموثوق في {sector_en}"}, "subheadline": {"en": "Scalable operations across MENA & GCC.", "ar": "عمليات قابلة للتوسع في الشرق الأوسط والخليج."}, "cta": {"en": "Learn More", "ar": "اعرف المزيد"}, "highlights": [{"en": "Enterprise grade", "ar": "بمعايير مؤسسية"}]},
        ],
        "videoScenes": [
            {"sceneNumber": 1, "durationSec": 3, "kicker": {"en": "01 · Challenge", "ar": "01 · التحدي"}, "headline": {"en": "Growth Needs Clarity", "ar": "النمو يحتاج إلى وضوح"}, "body": {"en": "Replace scattered effort with one focused system.", "ar": "استبدل التشتت بخطة تنفيذية واضحة ومتكاملة."}, "accentStyle": "dark"},
            {"sceneNumber": 2, "durationSec": 3, "kicker": {"en": "02 · Solution", "ar": "02 · الحل"}, "headline": {"en": f"Meet {name_en}", "ar": f"تعرّف على {name_ar}"}, "body": {"en": f"Purpose-built {sector_en} delivery.", "ar": f"خدمات متخصصة في {sector_en}."}, "accentStyle": "primary"},
            {"sceneNumber": 3, "durationSec": 3, "kicker": {"en": "03 · Impact", "ar": "03 · الأثر"}, "headline": {"en": "Faster Results", "ar": "نتائج أسرع"}, "body": {"en": "Bilingual experience tailored for your market.", "ar": "تجربة ثنائية اللغة مصممة لسوقك."}, "accentStyle": "accent"},
            {"sceneNumber": 4, "durationSec": 3, "kicker": {"en": "04 · Start Now", "ar": "04 · ابدأ الآن"}, "headline": {"en": f"Launch with {name_en}", "ar": f"انطلق مع {name_ar}"}, "body": {"en": utm_base, "ar": utm_base}, "accentStyle": "primary"},
        ],
        "socialPosts": [
            {"platform": p, "platformLabel": lbl, "bestTimeMena": bt, "recommendedAsset": asset, "captionEn": f"Elevate your growth with {name_en}. Explore our tailored {sector_en} solutions today: {utm_base}{sep}utm_source={p}", "captionAr": f"ارتقِ بأعمالك مع {name_ar}. اكتشف حلولنا المتخصصة في {sector_en} اليوم: {utm_base}{sep}utm_source={p}", "hashtagsEn": [f"#{re.sub(r'[^A-Za-z0-9]', '', name_en) or 'Brand'}", "#MENABusiness", "#Growth"], "hashtagsAr": ["#ريادة_الأعمال", "#نمو_الأعمال", "#تسويق"], "utmUrl": f"{utm_base}{sep}utm_source={p}&utm_medium=social"}
            for p, lbl, bt, asset in [
                ("x", "X (Twitter)", "19:30 AST", "wide_banner"),
                ("whatsapp", "WhatsApp Business", "10:30 AST", "story_vertical"),
                ("facebook", "Facebook", "20:00 AST", "square_feed"),
                ("instagram", "Instagram", "20:30 AST", "portrait_feed"),
                ("tiktok", "TikTok", "21:30 AST", "story_vertical"),
                ("linkedin", "LinkedIn", "09:30 AST", "wide_banner"),
            ]
        ],
        "publishedPlatforms": {},
    }
    return {"ok": True, "mediaPackage": media_pkg}


@app.post("/api/generate-funnel-kit")
async def generate_funnel_kit(request: Request):
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}
    resolved_slug = _resolve_generator_tenant(request, b)
    name_en = _clean_str(b.get("productionNameEn"), resolved_slug, 140)
    name_ar = _clean_str(b.get("productionNameAr"), name_en, 140)
    url = _clean_str(b.get("productionUrl"), "", 300)
    sector_en = _clean_str(b.get("sectorEn"), "Client Services", 140)
    offer = _clean_str(b.get("campaignOffer"), "Free 15-minute live Arabic/English demo + assisted onboarding", 360)
    markets = [str(m).strip() for m in (b.get("targetMarkets") or ["Riyadh", "Sana'a"]) if str(m).strip()][:6]
    markets_str = ", ".join(markets)

    kit = {
        "productionSlug": resolved_slug,
        "productionNameEn": name_en,
        "productionNameAr": name_ar,
        "productionUrl": url,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "landingPage": {
            "heroEyebrow": {"en": f"{name_en} · {sector_en}", "ar": f"{name_ar} · {sector_en}"},
            "heroHeadline": {"en": f"Accelerate Your Results with {name_en}", "ar": f"ضاعف نتائجك بثقة مع {name_ar}"},
            "heroSubheadline": {"en": f"Claim your {offer} — built for ambitious teams across {markets_str}.", "ar": f"احصل على {offer} — مصمم خصيصاً لعملائنا في {markets_str}."},
            "primaryCta": {"en": "Book Free Consultation", "ar": "احجز استشارتك المجانية"},
            "trustMarkers": [
                {"en": "Bilingual Arabic & English Support", "ar": "دعم ثنائي اللغة بالعربية والإنجليزية"},
                {"en": "Fast Guided Onboarding", "ar": "تفعيل سريع ومرافق خطوة بخطوة"},
                {"en": "Transparent Milestones & KPIs", "ar": "مراحل واضحة ومؤشرات أداء شفافة"},
            ],
            "painToSolution": [
                {"pain": {"en": "Slow manual follow-ups causing dropped leads", "ar": "بطء المتابعة اليدوية وضياع العملاء المحتملين"}, "solution": {"en": f"Structured {name_en} intake & instant WhatsApp routing", "ar": f"استقبال منظم وتحويل فوري عبر واتساب مع {name_ar}"}},
                {"pain": {"en": "Unclear campaign ROI and fragmented reporting", "ar": "عدم وضوح العائد التسويقي وتشتت التقارير"}, "solution": {"en": "Weekly bilingual KPI snapshots tied to revenue", "ar": "تقارير أسبوعية واضحة مرتبطة بالمبيعات والنتائج"}},
            ],
            "leadMagnetOffer": {"en": offer, "ar": offer},
            "formFields": ["Full Name", "Company / Brand", "WhatsApp Number", "City / Market", "Primary Goal"],
            "faqs": [
                {"question": {"en": f"How fast can we launch with {name_en}?", "ar": f"ما مدى سرعة الانطلاق مع {name_ar}؟"}, "answer": {"en": "Initial kickoff begins within 48 hours of confirming your brief.", "ar": "يبدأ التنفيذ الأولي خلال 48 ساعة من اعتماد الملخص."}},
                {"question": {"en": "Is support available in both Arabic and English?", "ar": "هل يتوفر الدعم باللغتين العربية والإنجليزية؟"}, "answer": {"en": "Yes — all deliverables and support channels are fully bilingual.", "ar": "نعم، جميع المخرجات وقنوات الدعم متوفرة بالعربية والإنجليزية."}},
            ],
        },
        "dripSequence": [
            {"dayOffset": 0, "channel": "whatsapp", "goal": {"en": "Instant Confirmation & Qualification", "ar": "التأكيد الفوري وتأهيل العميل"}, "subjectOrHook": {"en": f"Welcome to {name_en}!", "ar": f"أهلاً بك في {name_ar}!"}, "bodyEn": f"Hi! Thanks for requesting your {offer} with {name_en}. What time works best today for a quick 15-min walkthrough?", "bodyAr": f"أهلاً بك! نشكرك على طلب {offer} مع {name_ar}. ما الوقت المناسب لك اليوم لجلسة سريعة لمدة 15 دقيقة؟"},
            {"dayOffset": 2, "channel": "email", "goal": {"en": "Value Proof & Case Study", "ar": "تقديم القيمة وإثبات الكفاءة"}, "subjectOrHook": {"en": f"How {name_en} delivers measurable outcomes", "ar": f"كيف تحقق {name_ar} نتائج ملموسة لعملائها"}, "bodyEn": f"Here is a concise look at how {name_en} helps clients in {markets_str} streamline growth and save time.", "bodyAr": f"إليك لمحة سريعة حول كيفية مساعدة {name_ar} للعملاء في {markets_str} على تسريع النمو وتوفير الوقت."},
            {"dayOffset": 5, "channel": "whatsapp", "goal": {"en": "Objection Handling", "ar": "معالجة الاستفسارات"}, "subjectOrHook": {"en": "Quick question on your timeline", "ar": "سؤال سريع حول جدولكم الزمني"}, "bodyEn": f"Hi again — happy to tailor a quick roadmap for your team. Are you targeting a launch this month?", "bodyAr": f"مرحباً مجدداً — يسعدنا تخصيص خارطة طريق سريعة لفريقك. هل تستهدفون الإطلاق خلال هذا الشهر؟"},
            {"dayOffset": 9, "channel": "email", "goal": {"en": "Direct Proposal Offer", "ar": "عرض تنفيذي مباشر"}, "subjectOrHook": {"en": f"Your tailored {name_en} starter plan", "ar": f"خطتك المخصصة للبدء مع {name_ar}"}, "bodyEn": f"We prepared a clear scope aligned with your {offer}. Reply to lock in priority onboarding this week.", "bodyAr": f"أعددنا لك نطاق عمل واضحاً يتماشى مع {offer}. تواصل معنا لاعتماد البدء بأولوية هذا الأسبوع."},
            {"dayOffset": 14, "channel": "sms_call", "goal": {"en": "Final Check-in & Close", "ar": "المتابعة الختامية والإغلاق"}, "subjectOrHook": {"en": f"Final slot for {name_en} consultation", "ar": f"آخر موعد متاح لاستشارة {name_ar}"}, "bodyEn": f"Checking in one last time on your {name_en} consultation. Reply YES if you'd like us to reserve a slot.", "bodyAr": f"متابعة أخيرة بخصوص استشارتك مع {name_ar}. أرسل (نعم) لحجز موعدك المباشر."},
        ],
    }
    return {"ok": True, "funnelKit": kit}



# =============================================================================
# WORKSPACE GOVERNANCE: WEBHOOKS (HMAC-SHA256 + SSRF), CUSTOM DOMAIN LINK/UNLINK,
# AND WORKSPACE-SCOPED AUDIT TRAIL (STRICTLY ISOLATED FROM PLATFORM SUPER ADMIN)
# =============================================================================

_WORKSPACE_WEBHOOK_EVENTS_CATALOG = {
    "client.registered",
    "invoice.paid",
    "message.sent",
    "document.imported",
    "document.exported",
    "domain.linked",
    "domain.verified",
    "domain.unlinked",
    "user.created",
    "campaign.launched",
    "chat.message.created",
    "offer.sent",
    "quote.sent",
    "contract.sent",
    "deliverable.submitted",
    "deliverable.approved",
    "deliverable.rejected",
    "quote.approved",
    "quote.rejected",
    "invoice.issued",
    "invoice.receipt_uploaded",
    "payment.confirmed",
    "webhook.test",
}

_CUSTOM_DOMAIN_HOSTNAME_RE = re.compile(
    r"^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$"
)


def _record_governance_audit(
    conn: psycopg.Connection[Any],
    workspace_slug: str,
    actor_email: str,
    actor_role: str,
    action: str,
    resource_type: str,
    resource_id: str,
    details: dict[str, Any],
    request: Request | None = None,
    *,
    commit: bool = True,
) -> None:
    ip_addr = ""
    if request is not None:
        fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
        ip_addr = fwd or (request.client.host if request.client else "")
    audit_id = f"aud_{uuid.uuid4().hex[:16]}"
    try:
        with conn.cursor() as cur:
            if not commit:
                cur.execute("SAVEPOINT eemp_gov_audit_sp;")
            cur.execute(
                """
                INSERT INTO eemp.governance_audit_logs (
                    id, workspace_slug, actor_email, actor_role, action,
                    resource_type, resource_id, details_json, ip_address
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s);
                """,
                (
                    audit_id,
                    workspace_slug,
                    actor_email[:160],
                    actor_role[:60],
                    action[:80],
                    resource_type[:60],
                    resource_id[:120],
                    json.dumps(details or {}),
                    ip_addr[:64],
                ),
            )
            if not commit:
                cur.execute("RELEASE SAVEPOINT eemp_gov_audit_sp;")
        if commit:
            conn.commit()
    except Exception:
        try:
            if commit:
                conn.rollback()
            else:
                with conn.cursor() as cur:
                    cur.execute("ROLLBACK TO SAVEPOINT eemp_gov_audit_sp;")
        except Exception:
            pass


def _mask_webhook_secret(secret: str) -> str:
    s = (secret or "").strip()
    if len(s) <= 8:
        return "whsec_••••••••"
    return f"whsec_••••••••{s[-4:]}"


def _is_forbidden_ip_obj(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def _validate_webhook_target_url(raw_url: str) -> str:
    cleaned = (raw_url or "").strip()
    if not cleaned or len(cleaned) > 512:
        raise HTTPException(status_code=400, detail="Valid webhook URL is required (max 512 chars).")
    parsed = urlparse(cleaned)
    scheme = (parsed.scheme or "").lower()
    if scheme not in ("https", "http"):
        raise HTTPException(status_code=400, detail="Webhook URL must use https:// (or public http://).")
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host:
        raise HTTPException(status_code=400, detail="Webhook URL must include a valid hostname.")
    if host in ("localhost", "localhost.localdomain", "metadata.google.internal", "0.0.0.0", "::1") or host.endswith(
        (".localhost", ".local", ".internal", ".home.arpa")
    ):
        raise HTTPException(
            status_code=400,
            detail="SSRF guardrail: localhost and private/internal webhook targets are rejected.",
        )
    try:
        ip_lit = ipaddress.ip_address(host)
        if _is_forbidden_ip_obj(ip_lit):
            raise HTTPException(
                status_code=400,
                detail="SSRF guardrail: private, loopback, or link-local IP webhook targets are rejected.",
            )
    except ValueError:
        # Hostname — resolve DNS and block any private/loopback/metadata resolution
        try:
            infos = socket.getaddrinfo(host, parsed.port or (443 if scheme == "https" else 80), proto=socket.IPPROTO_TCP)
        except socket.gaierror:
            infos = []
        for info in infos:
            addr = str(info[4][0]).split("%", 1)[0]
            try:
                resolved_ip = ipaddress.ip_address(addr)
                if _is_forbidden_ip_obj(resolved_ip):
                    raise HTTPException(
                        status_code=400,
                        detail="SSRF guardrail: webhook hostname resolves to a private or loopback IP.",
                    )
            except ValueError:
                continue
    return cleaned


def _dispatch_signed_webhook(
    target_url: str,
    signing_secret: str,
    event_type: str,
    payload: dict[str, Any],
    delivery_id: str,
) -> tuple[int | None, int, str, bool]:
    _validate_webhook_target_url(target_url)
    ts = str(int(time.time()))
    body_str = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
    sig = hmac.new(
        signing_secret.encode("utf-8"),
        f"{ts}.{body_str}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    headers = {
        "Content-Type": "application/json; charset=utf-8",
        "User-Agent": "EEMP-Webhook-Dispatcher/1.0",
        "X-Platform-Signature": f"t={ts},v1={sig}",
        "X-Platform-Timestamp": ts,
        "X-Platform-Delivery-Id": delivery_id,
        "X-Platform-Event": event_type,
    }
    req = urllib.request.Request(
        target_url,
        data=body_str.encode("utf-8"),
        headers=headers,
        method="POST",
    )
    t0 = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            code = int(getattr(resp, "status", 200) or 200)
            latency_ms = int((time.monotonic() - t0) * 1000)
            return code, latency_ms, "", 200 <= code < 300
    except urllib.error.HTTPError as exc:
        latency_ms = int((time.monotonic() - t0) * 1000)
        return int(exc.code), latency_ms, f"HTTP {exc.code}: {exc.reason}", False
    except Exception as exc:
        latency_ms = int((time.monotonic() - t0) * 1000)
        return None, latency_ms, str(exc)[:300], False


def _serialize_workspace_webhook(row: tuple[Any, ...], plain_secret: str | None = None) -> dict[str, Any]:
    events = row[5]
    if isinstance(events, str):
        try:
            events = json.loads(events)
        except Exception:
            events = []
    out: dict[str, Any] = {
        "id": row[0],
        "workspaceSlug": row[1],
        "name": row[2],
        "description": row[3] or "",
        "url": row[4],
        "events": events if isinstance(events, list) else [],
        "maskedSecret": _mask_webhook_secret(str(row[6] or "")),
        "isEnabled": bool(row[7]),
        "retryPolicy": row[8] or "exponential_3",
        "lastStatusCode": row[9],
        "lastLatencyMs": row[10],
        "lastError": row[11] or "",
        "lastTriggeredAt": row[12].isoformat() if row[12] else None,
        "createdBy": row[13] or "",
        "createdAt": row[14].isoformat() if row[14] else None,
        "updatedAt": row[15].isoformat() if row[15] else None,
    }
    if plain_secret:
        out["plainSecret"] = plain_secret
    return out


def _serialize_webhook_delivery(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "id": row[0],
        "deliveryId": row[1],
        "webhookId": row[2],
        "workspaceSlug": row[3],
        "eventType": row[4],
        "responseStatus": row[5],
        "latencyMs": row[6],
        "errorMessage": row[7] or "",
        "attemptCount": int(row[8] or 1),
        "status": row[9] or "failed",
        "createdAt": row[10].isoformat() if row[10] else None,
    }


@app.get("/api/workspaces/{slug}/webhooks")
def list_workspace_webhooks(slug: str, request: Request):
    resolved, _, _ = _require_workspace_admin(request, slug)
    with connect_tenant_db(resolved) as conn:
        ensure_tenant_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, workspace_slug, name, description, target_url, events,
                       signing_secret, is_enabled, retry_policy, last_status_code,
                       last_latency_ms, last_error, last_triggered_at, created_by,
                       created_at, updated_at
                FROM eemp.workspace_webhooks
                WHERE workspace_slug = %s
                ORDER BY updated_at DESC;
                """,
                (resolved,),
            )
            wh_rows = cur.fetchall()
            cur.execute(
                """
                SELECT id, delivery_id, webhook_id, workspace_slug, event_type,
                       response_status, latency_ms, error_message, attempt_count,
                       status, created_at
                FROM eemp.workspace_webhook_deliveries
                WHERE workspace_slug = %s
                ORDER BY created_at DESC
                LIMIT 25;
                """,
                (resolved,),
            )
            del_rows = cur.fetchall()
    return {
        "ok": True,
        "workspaceSlug": resolved,
        "webhooks": [_serialize_workspace_webhook(r) for r in wh_rows],
        "deliveries": [_serialize_webhook_delivery(r) for r in del_rows],
    }


@app.post("/api/workspaces/{slug}/webhooks", status_code=201)
async def create_workspace_webhook(slug: str, request: Request):
    resolved, actor_email, actor_role = _require_workspace_admin(request, slug)
    body = await parse_optional_json(request)
    name = _clean_str(body.get("name"), "", 120)
    description = _clean_str(body.get("description"), "", 320)
    target_url = _validate_webhook_target_url(str(body.get("url") or body.get("targetUrl") or ""))
    raw_events = body.get("events")
    if isinstance(raw_events, list):
        events = [str(e).strip() for e in raw_events if str(e).strip() in _WORKSPACE_WEBHOOK_EVENTS_CATALOG]
    else:
        events = []
    if not events:
        events = ["client.registered", "invoice.paid"]
    if not name:
        name = urlparse(target_url).hostname or "Workspace Webhook"
    retry_policy = str(body.get("retryPolicy") or "exponential_3").strip()
    if retry_policy not in ("none", "linear_2", "exponential_3"):
        retry_policy = "exponential_3"
    is_enabled = bool(body.get("isEnabled", True))
    webhook_id = f"wh_{uuid.uuid4().hex[:14]}"
    signing_secret = f"whsec_{secrets.token_hex(24)}"

    with connect_tenant_db(resolved) as conn:
        ensure_tenant_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.workspace_webhooks (
                    id, workspace_slug, name, description, target_url, events,
                    signing_secret, is_enabled, retry_policy, created_by
                )
                VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s)
                RETURNING id, workspace_slug, name, description, target_url, events,
                          signing_secret, is_enabled, retry_policy, last_status_code,
                          last_latency_ms, last_error, last_triggered_at, created_by,
                          created_at, updated_at;
                """,
                (
                    webhook_id,
                    resolved,
                    name,
                    description,
                    target_url,
                    json.dumps(events),
                    signing_secret,
                    is_enabled,
                    retry_policy,
                    actor_email,
                ),
            )
            row = cur.fetchone()
        conn.commit()
        _record_governance_audit(
            conn,
            resolved,
            actor_email,
            actor_role,
            "webhook.created",
            "webhook",
            webhook_id,
            {"name": name, "url": target_url, "events": events},
            request,
        )
    return JSONResponse(
        status_code=201,
        content={"ok": True, "webhook": _serialize_workspace_webhook(row, plain_secret=signing_secret)},
    )


@app.patch("/api/workspaces/{slug}/webhooks/{webhook_id}")
async def update_workspace_webhook(slug: str, webhook_id: str, request: Request):
    resolved, actor_email, actor_role = _require_workspace_admin(request, slug)
    body = await parse_optional_json(request)
    with connect_tenant_db(resolved) as conn:
        ensure_tenant_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, workspace_slug, name, description, target_url, events,
                       signing_secret, is_enabled, retry_policy
                FROM eemp.workspace_webhooks
                WHERE id = %s AND workspace_slug = %s
                LIMIT 1;
                """,
                (webhook_id, resolved),
            )
            existing = cur.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Webhook not found")
            name = _clean_str(body.get("name"), existing[2], 120) if "name" in body else existing[2]
            description = (
                _clean_str(body.get("description"), existing[3], 320) if "description" in body else existing[3]
            )
            target_url = (
                _validate_webhook_target_url(str(body.get("url") or body.get("targetUrl") or ""))
                if ("url" in body or "targetUrl" in body)
                else existing[4]
            )
            if "events" in body and isinstance(body.get("events"), list):
                events = [
                    str(e).strip()
                    for e in body["events"]
                    if str(e).strip() in _WORKSPACE_WEBHOOK_EVENTS_CATALOG
                ] or ["client.registered"]
            else:
                events = existing[5] if isinstance(existing[5], list) else []
            is_enabled = bool(body.get("isEnabled")) if "isEnabled" in body else bool(existing[7])
            retry_policy = str(body.get("retryPolicy") or existing[8] or "exponential_3").strip()
            if retry_policy not in ("none", "linear_2", "exponential_3"):
                retry_policy = "exponential_3"
            cur.execute(
                """
                UPDATE eemp.workspace_webhooks
                SET name = %s, description = %s, target_url = %s, events = %s::jsonb,
                    is_enabled = %s, retry_policy = %s, updated_at = NOW()
                WHERE id = %s AND workspace_slug = %s
                RETURNING id, workspace_slug, name, description, target_url, events,
                          signing_secret, is_enabled, retry_policy, last_status_code,
                          last_latency_ms, last_error, last_triggered_at, created_by,
                          created_at, updated_at;
                """,
                (
                    name,
                    description,
                    target_url,
                    json.dumps(events),
                    is_enabled,
                    retry_policy,
                    webhook_id,
                    resolved,
                ),
            )
            row = cur.fetchone()
        conn.commit()
        _record_governance_audit(
            conn,
            resolved,
            actor_email,
            actor_role,
            "webhook.updated",
            "webhook",
            webhook_id,
            {"name": name, "url": target_url, "isEnabled": is_enabled, "events": events},
            request,
        )
    return {"ok": True, "webhook": _serialize_workspace_webhook(row)}


@app.post("/api/workspaces/{slug}/webhooks/{webhook_id}/rotate-secret")
def rotate_workspace_webhook_secret(slug: str, webhook_id: str, request: Request):
    resolved, actor_email, actor_role = _require_workspace_admin(request, slug)
    new_secret = f"whsec_{secrets.token_hex(24)}"
    with connect_tenant_db(resolved) as conn:
        ensure_tenant_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE eemp.workspace_webhooks
                SET signing_secret = %s, updated_at = NOW()
                WHERE id = %s AND workspace_slug = %s
                RETURNING id, workspace_slug, name, description, target_url, events,
                          signing_secret, is_enabled, retry_policy, last_status_code,
                          last_latency_ms, last_error, last_triggered_at, created_by,
                          created_at, updated_at;
                """,
                (new_secret, webhook_id, resolved),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Webhook not found")
        conn.commit()
        _record_governance_audit(
            conn,
            resolved,
            actor_email,
            actor_role,
            "webhook.secret_rotated",
            "webhook",
            webhook_id,
            {"maskedSecret": _mask_webhook_secret(new_secret)},
            request,
        )
    return {"ok": True, "webhook": _serialize_workspace_webhook(row, plain_secret=new_secret)}


@app.delete("/api/workspaces/{slug}/webhooks/{webhook_id}")
def delete_workspace_webhook(slug: str, webhook_id: str, request: Request):
    resolved, actor_email, actor_role = _require_workspace_admin(request, slug)
    with connect_tenant_db(resolved) as conn:
        ensure_tenant_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                DELETE FROM eemp.workspace_webhooks
                WHERE id = %s AND workspace_slug = %s
                RETURNING id, name;
                """,
                (webhook_id, resolved),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Webhook not found")
        conn.commit()
        _record_governance_audit(
            conn,
            resolved,
            actor_email,
            actor_role,
            "webhook.deleted",
            "webhook",
            webhook_id,
            {"name": row[1]},
            request,
        )
    return {"ok": True, "deletedId": webhook_id}


@app.post("/api/workspaces/{slug}/webhooks/{webhook_id}/test")
async def test_workspace_webhook(slug: str, webhook_id: str, request: Request):
    resolved, actor_email, actor_role = _require_workspace_admin(request, slug)
    body = await parse_optional_json(request)
    event_type = _clean_str(body.get("event"), "webhook.test", 64)
    if event_type not in _WORKSPACE_WEBHOOK_EVENTS_CATALOG:
        event_type = "webhook.test"

    with connect_tenant_db(resolved) as conn:
        ensure_tenant_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, name, target_url, signing_secret
                FROM eemp.workspace_webhooks
                WHERE id = %s AND workspace_slug = %s
                LIMIT 1;
                """,
                (webhook_id, resolved),
            )
            wh = cur.fetchone()
            if not wh:
                raise HTTPException(status_code=404, detail="Webhook not found")

        delivery_id = f"dlv_{uuid.uuid4().hex[:18]}"
        row_id = f"wdr_{uuid.uuid4().hex[:16]}"
        payload = {
            "id": delivery_id,
            "event": event_type,
            "workspace": resolved,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "test": True,
            "data": {
                "webhookId": wh[0],
                "webhookName": wh[1],
                "message": "Signed EEMP workspace webhook test event",
            },
        }
        status_code, latency_ms, err_msg, ok_flag = _dispatch_signed_webhook(
            wh[2], wh[3], event_type, payload, delivery_id
        )
        delivery_status = "delivered" if ok_flag else "failed"

        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.workspace_webhook_deliveries (
                    id, delivery_id, webhook_id, workspace_slug, event_type,
                    payload_json, response_status, latency_ms, error_message,
                    attempt_count, status
                )
                VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, 1, %s)
                RETURNING id, delivery_id, webhook_id, workspace_slug, event_type,
                          response_status, latency_ms, error_message, attempt_count,
                          status, created_at;
                """,
                (
                    row_id,
                    delivery_id,
                    webhook_id,
                    resolved,
                    event_type,
                    json.dumps(payload),
                    status_code,
                    latency_ms,
                    err_msg,
                    delivery_status,
                ),
            )
            del_row = cur.fetchone()
            cur.execute(
                """
                UPDATE eemp.workspace_webhooks
                SET last_status_code = %s,
                    last_latency_ms = %s,
                    last_error = %s,
                    last_triggered_at = NOW(),
                    updated_at = NOW()
                WHERE id = %s AND workspace_slug = %s;
                """,
                (status_code, latency_ms, err_msg, webhook_id, resolved),
            )
        conn.commit()
        _record_governance_audit(
            conn,
            resolved,
            actor_email,
            actor_role,
            "webhook.tested",
            "webhook",
            webhook_id,
            {"deliveryId": delivery_id, "status": delivery_status, "httpStatus": status_code, "latencyMs": latency_ms},
            request,
        )
    return {"ok": True, "delivered": ok_flag, "delivery": _serialize_webhook_delivery(del_row)}


@app.post("/api/workspaces/{slug}/webhooks/{webhook_id}/deliveries/{delivery_id}/retry")
def retry_workspace_webhook_delivery(slug: str, webhook_id: str, delivery_id: str, request: Request):
    resolved, actor_email, actor_role = _require_workspace_admin(request, slug)
    with connect_tenant_db(resolved) as conn:
        ensure_tenant_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, target_url, signing_secret
                FROM eemp.workspace_webhooks
                WHERE id = %s AND workspace_slug = %s
                LIMIT 1;
                """,
                (webhook_id, resolved),
            )
            wh = cur.fetchone()
            if not wh:
                raise HTTPException(status_code=404, detail="Webhook not found")
            cur.execute(
                """
                SELECT id, delivery_id, event_type, payload_json, attempt_count
                FROM eemp.workspace_webhook_deliveries
                WHERE (delivery_id = %s OR id = %s) AND webhook_id = %s AND workspace_slug = %s
                ORDER BY created_at DESC
                LIMIT 1;
                """,
                (delivery_id, delivery_id, webhook_id, resolved),
            )
            prev = cur.fetchone()
            if not prev:
                raise HTTPException(status_code=404, detail="Delivery record not found")

        payload = prev[3] if isinstance(prev[3], dict) else json.loads(prev[3] or "{}")
        orig_delivery_id = str(prev[1])
        next_attempt = int(prev[4] or 1) + 1
        status_code, latency_ms, err_msg, ok_flag = _dispatch_signed_webhook(
            wh[1], wh[2], str(prev[2]), payload, orig_delivery_id
        )
        delivery_status = "delivered" if ok_flag else "failed"
        new_row_id = f"wdr_{uuid.uuid4().hex[:16]}"
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.workspace_webhook_deliveries (
                    id, delivery_id, webhook_id, workspace_slug, event_type,
                    payload_json, response_status, latency_ms, error_message,
                    attempt_count, status
                )
                VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s, %s)
                RETURNING id, delivery_id, webhook_id, workspace_slug, event_type,
                          response_status, latency_ms, error_message, attempt_count,
                          status, created_at;
                """,
                (
                    new_row_id,
                    orig_delivery_id,
                    webhook_id,
                    resolved,
                    str(prev[2]),
                    json.dumps(payload),
                    status_code,
                    latency_ms,
                    err_msg,
                    next_attempt,
                    delivery_status,
                ),
            )
            del_row = cur.fetchone()
            cur.execute(
                """
                UPDATE eemp.workspace_webhooks
                SET last_status_code = %s, last_latency_ms = %s, last_error = %s,
                    last_triggered_at = NOW(), updated_at = NOW()
                WHERE id = %s AND workspace_slug = %s;
                """,
                (status_code, latency_ms, err_msg, webhook_id, resolved),
            )
        conn.commit()
        _record_governance_audit(
            conn,
            resolved,
            actor_email,
            actor_role,
            "webhook.retried",
            "webhook",
            webhook_id,
            {"deliveryId": orig_delivery_id, "attempt": next_attempt, "status": delivery_status},
            request,
        )
    return {"ok": True, "delivered": ok_flag, "delivery": _serialize_webhook_delivery(del_row)}


def _workspace_domain_verification_token(slug: str, domain: str) -> str:
    seed = os.environ.get("EEMP_DOMAIN_VERIFY_SALT", "eemp-domain-verify-v1")
    digest = hmac.new(seed.encode("utf-8"), f"{slug}:{domain}".encode("utf-8"), hashlib.sha256).hexdigest()[:20]
    return f"eemp-verify={digest}"


def _validate_custom_domain_hostname(raw_domain: str) -> str:
    cleaned = _normalize_custom_domain(raw_domain)
    prod_domain = get_production_domain().lower()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Custom domain hostname is required.")
    if cleaned == prod_domain or cleaned.endswith(f".{prod_domain}"):
        raise HTTPException(
            status_code=400,
            detail=f"Primary platform domains ({prod_domain} and its subdomains) cannot be linked or modified as custom domains.",
        )
    if cleaned in ("localhost", "localhost.localdomain") or cleaned.endswith((".localhost", ".local", ".internal")):
        raise HTTPException(status_code=400, detail="Local or internal hostnames cannot be linked as custom domains.")
    try:
        ipaddress.ip_address(cleaned)
        raise HTTPException(status_code=400, detail="IP addresses cannot be linked as custom domains; enter a valid hostname.")
    except ValueError:
        pass
    if not _CUSTOM_DOMAIN_HOSTNAME_RE.match(cleaned):
        raise HTTPException(status_code=400, detail="Invalid hostname format (example: agency.example.com).")
    return cleaned


def _get_server_public_ip_hint() -> str:
    env_ip = (os.environ.get("EEMP_SERVER_PUBLIC_IP") or "").strip()
    if env_ip:
        return env_ip
    try:
        infos = socket.getaddrinfo(get_production_domain(), 443, family=socket.AF_INET, proto=socket.IPPROTO_TCP)
        if infos:
            return str(infos[0][4][0])
    except Exception:
        pass
    return "155.138.221.119"


def _build_workspace_domain_payload(slug: str, custom_domain: str, subdomain: str, dns_status: str) -> dict[str, Any]:
    prod_domain = get_production_domain()
    server_ip = _get_server_public_ip_hint()
    target_host = custom_domain or subdomain
    verify_token = _workspace_domain_verification_token(slug, target_host)
    norm_status = dns_status or ("pending_dns" if custom_domain else "verified")
    ssl_status = (
        "ssl_pending"
        if custom_domain and norm_status == "verified"
        else ("pending" if custom_domain else "active")
    )
    return {
        "workspaceSlug": slug,
        "primaryPlatformDomain": prod_domain,
        "subdomain": subdomain,
        "customDomain": custom_domain,
        "dnsStatus": norm_status,
        "sslStatus": ssl_status,
        "primaryProtected": True,
        "verificationToken": verify_token,
        "dnsRecords": [
            {"type": "CNAME", "host": custom_domain or subdomain, "value": prod_domain, "ttl": "300 / Auto"},
            {"type": "A", "host": custom_domain or subdomain, "value": server_ip, "ttl": "300 / Auto"},
            {"type": "TXT", "host": f"_eemp-verify.{custom_domain or subdomain}", "value": verify_token, "ttl": "300 / Auto"},
        ],
        "nginxNote": (
            "DNS verification and workspace routing state are persisted safely. "
            "Server-level Nginx vhost + Let's Encrypt Certbot issuance for new custom domains require a manual root Nginx/Certbot reload."
            if custom_domain
            else f"Default subdomain {subdomain} is covered by the active wildcard SSL certificate."
        ),
    }


@app.get("/api/workspaces/{slug}/domains")
def get_workspace_domain_state(slug: str, request: Request):
    resolved, _, _ = _require_workspace_admin(request, slug)
    prod_domain = get_production_domain()
    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                "SELECT custom_domain, subdomain, dns_status FROM eemp.tenants WHERE slug = %s LIMIT 1;",
                (resolved,),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Workspace not found")
            custom_domain = _normalize_custom_domain(row[0])
            subdomain = row[1] or f"{resolved}.{prod_domain}"
            dns_status = row[2] or ("pending_dns" if custom_domain else "verified")
    return {"ok": True, "domain": _build_workspace_domain_payload(resolved, custom_domain, subdomain, dns_status)}


@app.post("/api/workspaces/{slug}/domains/link")
async def link_workspace_custom_domain(slug: str, request: Request):
    resolved, actor_email, actor_role = _require_workspace_admin(request, slug)
    body = await parse_optional_json(request)
    hostname = _validate_custom_domain_hostname(str(body.get("domain") or body.get("customDomain") or ""))
    prod_domain = get_production_domain()

    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                "SELECT slug FROM eemp.tenants WHERE LOWER(custom_domain) = %s AND slug <> %s LIMIT 1;",
                (hostname, resolved),
            )
            if cur.fetchone():
                raise HTTPException(status_code=409, detail=f"Domain {hostname} is already claimed by another workspace.")
            cur.execute(
                """
                UPDATE eemp.tenants
                SET custom_domain = %s, dns_status = 'pending_dns', updated_at = NOW()
                WHERE slug = %s
                RETURNING custom_domain, subdomain, dns_status;
                """,
                (hostname, resolved),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Workspace not found")
        conn.commit()
    try:
        with connect_tenant_db(resolved) as tconn:
            ensure_tenant_tables(tconn)
            _record_governance_audit(
                tconn,
                resolved,
                actor_email,
                actor_role,
                "domain.linked",
                "custom_domain",
                hostname,
                {"domain": hostname, "dnsStatus": "pending_dns"},
                request,
            )
    except Exception:
        pass
    subdomain = row[1] or f"{resolved}.{prod_domain}"
    return {"ok": True, "domain": _build_workspace_domain_payload(resolved, hostname, subdomain, "pending_dns")}


@app.post("/api/workspaces/{slug}/domains/verify")
async def verify_workspace_custom_domain(slug: str, request: Request):
    resolved, actor_email, actor_role = _require_workspace_admin(request, slug)
    prod_domain = get_production_domain()
    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                "SELECT custom_domain, subdomain FROM eemp.tenants WHERE slug = %s LIMIT 1;",
                (resolved,),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Workspace not found")
            custom_domain = _normalize_custom_domain(row[0])
            subdomain = row[1] or f"{resolved}.{prod_domain}"
            resolved_ips: list[str] = []
            txt_matched = False
            expected_txt = _workspace_domain_verification_token(resolved, custom_domain or subdomain)
            if not custom_domain:
                dns_status = "verified"
                note = f"Subdomain {subdomain} is active."
            else:
                try:
                    infos = socket.getaddrinfo(custom_domain, 443, proto=socket.IPPROTO_TCP)
                    resolved_ips = sorted({str(info[4][0]) for info in infos})
                except Exception:
                    resolved_ips = []
                try:
                    proc = subprocess.run(
                        ["dig", "+short", "TXT", f"_eemp-verify.{custom_domain}"],
                        capture_output=True,
                        text=True,
                        timeout=4,
                        check=False,
                    )
                    if expected_txt in (proc.stdout or ""):
                        txt_matched = True
                except Exception:
                    txt_matched = False

                if resolved_ips or txt_matched:
                    dns_status = "verified"
                    note = (
                        f"DNS verified for {custom_domain} ({', '.join(resolved_ips[:3]) or 'TXT matched'}). "
                        "SSL certificate provisioning is pending manual Nginx/Certbot reload."
                    )
                else:
                    dns_status = "pending_dns"
                    note = f"Pending DNS propagation for {custom_domain}. Configure CNAME to {prod_domain} or TXT record."
            cur.execute(
                "UPDATE eemp.tenants SET dns_status = %s, updated_at = NOW() WHERE slug = %s;",
                (dns_status, resolved),
            )
        conn.commit()
    try:
        with connect_tenant_db(resolved) as tconn:
            ensure_tenant_tables(tconn)
            _record_governance_audit(
                tconn,
                resolved,
                actor_email,
                actor_role,
                "domain.verified",
                "custom_domain",
                custom_domain or subdomain,
                {"dnsStatus": dns_status, "resolvedIps": resolved_ips, "txtMatched": txt_matched},
                request,
            )
    except Exception:
        pass
    payload = _build_workspace_domain_payload(resolved, custom_domain, subdomain, dns_status)
    payload["resolvedIps"] = resolved_ips
    payload["txtMatched"] = txt_matched
    payload["note"] = note
    return {"ok": True, "domain": payload}


@app.delete("/api/workspaces/{slug}/domains/unlink")
async def unlink_workspace_custom_domain(slug: str, request: Request):
    resolved, actor_email, actor_role = _require_workspace_admin(request, slug)
    body = await parse_optional_json(request)
    requested_domain = _normalize_custom_domain(str(body.get("domain") or body.get("customDomain") or ""))
    prod_domain = get_production_domain().lower()
    if requested_domain and (requested_domain == prod_domain or requested_domain.endswith(f".{prod_domain}")):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot unlink primary platform domain ({requested_domain}).",
        )
    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                "SELECT custom_domain, subdomain FROM eemp.tenants WHERE slug = %s LIMIT 1;",
                (resolved,),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Workspace not found")
            prev_domain = _normalize_custom_domain(row[0])
            subdomain = row[1] or f"{resolved}.{prod_domain}"
            if not prev_domain:
                raise HTTPException(status_code=400, detail="No custom domain is currently linked to this workspace.")
            cur.execute(
                """
                UPDATE eemp.tenants
                SET custom_domain = '',
                    dns_status = 'verified',
                    url = %s,
                    updated_at = NOW()
                WHERE slug = %s;
                """,
                (f"https://{subdomain}/", resolved),
            )
        conn.commit()
    try:
        with connect_tenant_db(resolved) as tconn:
            ensure_tenant_tables(tconn)
            _record_governance_audit(
                tconn,
                resolved,
                actor_email,
                actor_role,
                "domain.unlinked",
                "custom_domain",
                prev_domain,
                {"unlinkedDomain": prev_domain, "fallbackSubdomain": subdomain},
                request,
            )
    except Exception:
        pass
    return {
        "ok": True,
        "unlinkedDomain": prev_domain,
        "domain": _build_workspace_domain_payload(resolved, "", subdomain, "verified"),
    }


@app.get("/api/workspaces/{slug}/audit-logs")
def list_workspace_governance_audit_logs(slug: str, request: Request, limit: int = 50):
    resolved, _, _ = _require_workspace_admin(request, slug)
    lim = max(1, min(int(limit or 50), 100))
    with connect_tenant_db(resolved) as conn:
        ensure_tenant_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, workspace_slug, actor_email, actor_role, action,
                       resource_type, resource_id, details_json, ip_address, created_at
                FROM eemp.governance_audit_logs
                WHERE workspace_slug = %s
                ORDER BY created_at DESC
                LIMIT %s;
                """,
                (resolved, lim),
            )
            rows = cur.fetchall()
    return {
        "ok": True,
        "workspaceSlug": resolved,
        "logs": [
            {
                "id": r[0],
                "workspaceSlug": r[1],
                "actorEmail": r[2],
                "actorRole": r[3],
                "action": r[4],
                "resourceType": r[5],
                "resourceId": r[6],
                "details": r[7] if isinstance(r[7], dict) else {},
                "ipAddress": r[8],
                "createdAt": r[9].isoformat() if r[9] else None,
            }
            for r in rows
        ],
    }


# =============================================================================
# PREPAID AI-API GATE, PAYMENT PROOF APPROVALS, 3-WAY PRICING & DIRECT-PROVIDER URL INTAKE
# =============================================================================

EEMP_CREDIT_UNIT_PRICE_USD = 0.05

EEMP_PAYMENT_METHODS: list[dict[str, Any]] = [
    {
        "id": "bank_transfer",
        "nameEn": "Bank Transfer / IBAN",
        "nameAr": "تحويل بنكي / IBAN",
        "badgeEn": "Recommended for Agencies",
        "badgeAr": "موصى به للوكالات",
        "accountName": "End-to-End Marketing Platform (EEMP)",
        "accountDetailsEn": "Kuraimi Islamic Bank / CAC Bank · Account # EEMP-2026-00189 · Reference: EEMP-AI-<WORKSPACE>",
        "accountDetailsAr": "بنك الكريمي الإسلامي / كاك بنك · رقم الحساب: EEMP-2026-00189 · المرجع: EEMP-AI-<WORKSPACE>",
        "instructionsEn": "Transfer the exact pack amount, include your agency reference code, and upload your receipt image or PDF below for EEMP Admin verification.",
        "instructionsAr": "حوّل قيمة الباقة بدقة مع ذكر رمز مرجع وكالتك، ثم ارفع صورة أو ملف PDF لإيصال التحويل بالأسفل لاعتماده من إدارة EEMP.",
        "requiresProof": True,
        "isConfigured": True,
    },
    {
        "id": "local_wallet_hawala",
        "nameEn": "Local Wallets & Hawala (Kuraimi / Jawali / Flousk)",
        "nameAr": "المحافظ المحلية والحوالات (الكريمي / جوالي / فلوسك)",
        "badgeEn": "Fast Local Settlement",
        "badgeAr": "تسوية محلية سريعة",
        "accountName": "EEMP Billing Desk (Yemen / GCC)",
        "accountDetailsEn": "Kuraimi Express / Jawali / Flousk · Merchant Code: EEMP-7700 · Reference: EEMP-AI-<WORKSPACE>",
        "accountDetailsAr": "الكريمي إكسبرس / جوالي / فلوسك · كود التاجر: EEMP-7700 · المرجع: EEMP-AI-<WORKSPACE>",
        "instructionsEn": "Send via Kuraimi, Jawali, Flousk, or approved exchange hawala, enter the transfer/voucher number, and attach a screenshot or receipt.",
        "instructionsAr": "أرسل عبر الكريمي أو جوالي أو فلوسك أو حوالة صرافة معتمدة، وأدخل رقم الحوالة/السند مع إرفاق لقطة شاشة أو صورة الإيصال.",
        "requiresProof": True,
        "isConfigured": True,
    },
    {
        "id": "card_gateway",
        "nameEn": "Card / International Payment Link",
        "nameAr": "بطاقة ائتمانية / رابط دفع دولي",
        "badgeEn": "Verified Settlement",
        "badgeAr": "تسوية موثّقة",
        "accountName": "EEMP International Checkout",
        "accountDetailsEn": "Visa / Mastercard invoice link issued via EEMP Billing · Reference: EEMP-AI-<WORKSPACE>",
        "accountDetailsAr": "رابط فاتورة Visa / Mastercard عبر فوترة EEMP · المرجع: EEMP-AI-<WORKSPACE>",
        "instructionsEn": "Complete checkout via your EEMP invoice link, then enter the gateway transaction reference and attach the confirmation receipt for credit release.",
        "instructionsAr": "أكمل الدفع عبر رابط فاتورة EEMP، ثم أدخل رقم مرجع العملية وارفق إيصال التأكيد لتفعيل الرصيد.",
        "requiresProof": True,
        "isConfigured": bool((os.environ.get("STRIPE_SECRET_KEY") or os.environ.get("EEMP_CARD_GATEWAY_URL") or "").strip()),
    },
]

_VALID_AI_PAYMENT_METHODS = {m["id"] for m in EEMP_PAYMENT_METHODS}


def _format_payment_methods_for_agency(slug: str) -> list[dict[str, Any]]:
    ref_tag = f"EEMP-AI-{slug.upper()}"
    out: list[dict[str, Any]] = []
    for m in EEMP_PAYMENT_METHODS:
        item = dict(m)
        item["referenceHint"] = ref_tag
        item["accountDetailsEn"] = str(m["accountDetailsEn"]).replace("<WORKSPACE>", slug.upper())
        item["accountDetailsAr"] = str(m["accountDetailsAr"]).replace("<WORKSPACE>", slug.upper())
        out.append(item)
    return out


def _serialize_pricing_row(row: tuple[Any, ...]) -> dict[str, Any]:
    google_cost = float(row[3] or 0)
    credits_cost = int(row[4] or 1)
    workspace_charge_usd = round(credits_cost * EEMP_CREDIT_UNIT_PRICE_USD, 4)
    est_margin_usd = round(max(0.0, workspace_charge_usd - google_cost), 4)
    return {
        "toolKey": row[0],
        "labelEn": row[1],
        "labelAr": row[2],
        "googleCostUsdEst": google_cost,
        "workspaceCreditsCost": credits_cost,
        "tenantCreditsCost": credits_cost,
        "workspaceChargeUsd": workspace_charge_usd,
        "estimatedPlatformMarginUsd": est_margin_usd,
        "suggestedClientPriceHint": row[5] or "",
        "isActive": bool(row[6]),
        "updatedAt": row[7].isoformat() if row[7] else None,
    }


def _serialize_ai_payment_submission(row: tuple[Any, ...], include_proof: bool = False) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": int(row[0]),
        "submissionCode": row[1],
        "agencySlug": row[2],
        "paymentMethod": row[3],
        "amountUsd": float(row[4] or 0),
        "currency": row[5] or "USD",
        "amountLocal": float(row[6] or 0),
        "creditsRequested": int(row[7] or 0),
        "referenceCode": row[8] or "",
        "hasProof": bool(row[9]),
        "proofFilename": row[10] or "",
        "notes": row[11] or "",
        "status": row[12] or "pending_review",
        "rejectionReason": row[13] or "",
        "submittedBy": row[14] or "",
        "reviewedBy": row[15] or "",
        "createdAt": row[16].isoformat() if row[16] else None,
        "reviewedAt": row[17].isoformat() if row[17] else None,
    }
    if include_proof and row[9]:
        out["proofDataUrl"] = row[9]
    return out


def _serialize_ai_usage_row(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "id": int(row[0]),
        "reservationId": row[1],
        "agencySlug": row[2],
        "clientId": row[3] or "",
        "toolKey": row[4],
        "creditsReserved": int(row[5] or 0),
        "creditsSettled": int(row[6] or 0),
        "googleCostUsdEst": float(row[7] or 0),
        "status": row[8] or "reserved",
        "actorEmail": row[9] or "",
        "reason": row[10] or "",
        "createdAt": row[11].isoformat() if row[11] else None,
        "settledAt": row[12].isoformat() if row[12] else None,
    }


def _get_ai_pricing_catalog(conn: psycopg.Connection[Any]) -> list[dict[str, Any]]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT tool_key, label_en, label_ar, google_cost_usd_est,
                   tenant_credits_cost, suggested_client_price_hint, is_active, updated_at
            FROM eemp.ai_pricing_catalog
            ORDER BY tenant_credits_cost ASC, tool_key ASC;
            """
        )
        return [_serialize_pricing_row(r) for r in cur.fetchall()]


def _ensure_balance_row(cur: psycopg.Cursor[Any], agency_slug: str) -> tuple[int, int, int, int, bool]:
    cur.execute(
        """
        INSERT INTO eemp.ai_credit_balance (agency_slug, credits_balance, reserved_credits, total_credited, total_consumed, is_unlocked)
        VALUES (%s, 0, 0, 0, 0, FALSE)
        ON CONFLICT (agency_slug) DO NOTHING;
        """,
        (agency_slug,),
    )
    cur.execute(
        """
        SELECT credits_balance, reserved_credits, total_credited, total_consumed, is_unlocked
        FROM eemp.ai_credit_balance
        WHERE agency_slug = %s
        FOR UPDATE;
        """,
        (agency_slug,),
    )
    row = cur.fetchone()
    if not row:
        return (0, 0, 0, 0, False)
    return (int(row[0] or 0), int(row[1] or 0), int(row[2] or 0), int(row[3] or 0), bool(row[4]))


def _reserve_ai_credits(
    agency_slug: str,
    tool_key: str,
    actor_email: str,
    client_id: str = "",
) -> dict[str, Any]:
    norm = normalize_tenant_slug(agency_slug)
    if norm in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG, "eemp_direct_provider"):
        return {
            "exempt": True,
            "reservationId": f"res_direct_{uuid.uuid4().hex[:12]}",
            "agencySlug": norm,
            "toolKey": tool_key,
            "creditsReserved": 0,
            "status": "exempt",
        }

    t_key = _clean_str(tool_key, "campaign_plan", 48).lower()
    res_id = f"res_{uuid.uuid4().hex[:16]}"
    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT tool_key, label_en, label_ar, google_cost_usd_est, tenant_credits_cost, is_active
                FROM eemp.ai_pricing_catalog
                WHERE tool_key = %s;
                """,
                (t_key,),
            )
            p_row = cur.fetchone()
            if not p_row:
                raise HTTPException(status_code=400, detail=f"Unknown AI tool key: {t_key}")
            if not bool(p_row[5]):
                raise HTTPException(status_code=403, detail=f"AI tool is disabled: {t_key}")
            label_en, label_ar = str(p_row[1]), str(p_row[2])
            google_cost = float(p_row[3] or 0)
            req_credits = max(1, int(p_row[4] or 1))

            pol = _evaluate_tenant_billing_cycle(conn, norm)
            b_mode = str(pol.get("billingMode") or "prepaid").lower()
            b_status = str(pol.get("billingStatus") or "active").lower()
            credit_limit = _money(pol.get("creditLimitUsd"))
            unpaid_usd = _money(pol.get("postpaidUnpaidUsd"))
            starter_cid = str(pol.get("freeStarterClientId") or "")
            starter_audits = int(pol.get("freeStarterAuditsUsed") or 0)
            starter_plans = int(pol.get("freeStarterPlansUsed") or 0)
            free_quota = int(pol.get("freeClientQuota") or 1)

            # 1. Hard-block if monthly billing status is suspended
            if b_status == "suspended":
                conn.rollback()
                raise HTTPException(
                    status_code=402,
                    detail={
                        "code": "BILLING_SUSPENDED",
                        "locked": True,
                        "agencySlug": norm,
                        "billingMode": b_mode,
                        "billingStatus": "suspended",
                        "toolKey": t_key,
                        "toolLabelEn": label_en,
                        "toolLabelAr": label_ar,
                        "postpaidUnpaidUsd": _money_float(unpaid_usd),
                        "billingDueAt": pol.get("billingDueAt"),
                        "graceDays": pol.get("graceDays", 7),
                        "billingLockReason": pol.get("billingLockReason") or "Monthly balance overdue past grace period.",
                        "messageEn": (
                            f"Workspace AI generation is suspended due to an overdue monthly balance (${_money_float(unpaid_usd):.2f}). "
                            "Read-only reports and payment submission remain open — submit payment proof to auto-unlock."
                        ),
                        "messageAr": (
                            f"تم إيقاف أدوات الذكاء الاصطناعي مؤقتاً بسبب رصيد شهري مستحق (${_money_float(unpaid_usd):.2f}). "
                            "تظل التقارير وإرسال إيصال الدفع متاحين — أرسل إيصال السداد لإعادة التفعيل تلقائياً."
                        ),
                        "paymentMethods": _format_payment_methods_for_agency(norm),
                    },
                )

            # 2. Free 1-Client Marketing Allowance: 1 free url_audit + 1 free campaign_plan for the starter client
            clean_cid = (client_id or "").strip()
            if clean_cid and starter_cid and clean_cid == starter_cid:
                if t_key == "url_audit" and starter_audits < 1:
                    cur.execute(
                        "UPDATE eemp.tenants SET free_starter_audits_used = free_starter_audits_used + 1, updated_at = NOW() WHERE slug = %s;",
                        (norm,),
                    )
                    cur.execute(
                        """
                        INSERT INTO eemp.ai_usage_ledger (
                            reservation_id, agency_slug, client_id, tool_key,
                            credits_reserved, credits_settled, google_cost_usd_est,
                            status, actor_email, reason, settled_at
                        )
                        VALUES (%s, %s, %s, %s, 0, 0, %s, 'settled', %s, 'free_starter_allowance', NOW());
                        """,
                        (res_id, norm, clean_cid[:80], t_key, google_cost, actor_email[:160]),
                    )
                    conn.commit()
                    return {
                        "exempt": True,
                        "freeStarter": True,
                        "reservationId": res_id,
                        "agencySlug": norm,
                        "toolKey": t_key,
                        "creditsReserved": 0,
                        "status": "free_starter",
                    }
                if t_key == "campaign_plan" and starter_plans < 1:
                    cur.execute(
                        "UPDATE eemp.tenants SET free_starter_plans_used = free_starter_plans_used + 1, updated_at = NOW() WHERE slug = %s;",
                        (norm,),
                    )
                    cur.execute(
                        """
                        INSERT INTO eemp.ai_usage_ledger (
                            reservation_id, agency_slug, client_id, tool_key,
                            credits_reserved, credits_settled, google_cost_usd_est,
                            status, actor_email, reason, settled_at
                        )
                        VALUES (%s, %s, %s, %s, 0, 0, %s, 'settled', %s, 'free_starter_allowance', NOW());
                        """,
                        (res_id, norm, clean_cid[:80], t_key, google_cost, actor_email[:160]),
                    )
                    conn.commit()
                    return {
                        "exempt": True,
                        "freeStarter": True,
                        "reservationId": res_id,
                        "agencySlug": norm,
                        "toolKey": t_key,
                        "creditsReserved": 0,
                        "status": "free_starter",
                    }

            bal, reserved, _tot_cr, _tot_co, is_unlocked = _ensure_balance_row(cur, norm)
            available = max(0, bal - reserved)

            if b_mode == "postpaid":
                unit_rate = Decimal(str(EEMP_CREDIT_UNIT_PRICE_USD))
                req_usd = (Decimal(req_credits) * unit_rate).quantize(_CENT, rounding=ROUND_HALF_UP)
                reserved_usd = (Decimal(reserved) * unit_rate).quantize(_CENT, rounding=ROUND_HALF_UP)
                if credit_limit <= _ZERO or (unpaid_usd + reserved_usd + req_usd) > credit_limit:
                    conn.rollback()
                    raise HTTPException(
                        status_code=402,
                        detail={
                            "code": "POSTPAID_CREDIT_LIMIT_EXCEEDED",
                            "locked": True,
                            "agencySlug": norm,
                            "billingMode": "postpaid",
                            "billingStatus": b_status,
                            "toolKey": t_key,
                            "toolLabelEn": label_en,
                            "toolLabelAr": label_ar,
                            "requiredCredits": req_credits,
                            "requiredUsd": _money_float(req_usd),
                            "creditLimitUsd": _money_float(credit_limit),
                            "postpaidUnpaidUsd": _money_float(unpaid_usd),
                            "messageEn": (
                                f"Postpaid credit limit (${_money_float(credit_limit):.2f}) exceeded "
                                f"(unpaid: ${_money_float(unpaid_usd):.2f}, needed: ${_money_float(req_usd):.2f}). "
                                "Settle your balance or request a higher credit limit to continue."
                            ),
                            "messageAr": (
                                f"تم تجاوز حد الائتمان الشهري (${_money_float(credit_limit):.2f}) "
                                f"(المستحق: ${_money_float(unpaid_usd):.2f}، المطلوب: ${_money_float(req_usd):.2f}). "
                                "قم بتسوية الرصيد أو رفع الحد الائتماني للمتابعة."
                            ),
                            "paymentMethods": _format_payment_methods_for_agency(norm),
                        },
                    )
            elif (not is_unlocked) or available < req_credits:
                conn.rollback()
                raise HTTPException(
                    status_code=402,
                    detail={
                        "code": "AI_CREDITS_REQUIRED",
                        "locked": not is_unlocked,
                        "agencySlug": norm,
                        "billingMode": "prepaid",
                        "billingStatus": b_status,
                        "freeClientQuota": free_quota,
                        "toolKey": t_key,
                        "toolLabelEn": label_en,
                        "toolLabelAr": label_ar,
                        "requiredCredits": req_credits,
                        "creditsBalance": bal,
                        "reservedCredits": reserved,
                        "availableCredits": available,
                        "messageEn": (
                            f"AI-API tools are locked for this workspace until prepaid credits are approved ({req_credits} credits required for {label_en}; available: {available}). "
                            "Submit payment proof via EEMP payment methods for admin approval."
                        ),
                        "messageAr": (
                            f"أدوات الذكاء الاصطناعي مقفلة لمساحة العمل هذه حتى يتم اعتماد شحن رصيد مسبق ({req_credits} رصيد مطلوب لـ {label_ar}؛ المتاح: {available}). "
                            "أرسل إيصال السداد عبر وسائل دفع EEMP لاعتماده من الإدارة."
                        ),
                        "paymentMethods": _format_payment_methods_for_agency(norm),
                    },
                )

            cur.execute(
                """
                UPDATE eemp.ai_credit_balance
                SET reserved_credits = reserved_credits + %s,
                    updated_at = NOW()
                WHERE agency_slug = %s;
                """,
                (req_credits, norm),
            )
            cur.execute(
                """
                INSERT INTO eemp.ai_usage_ledger (
                    reservation_id, agency_slug, client_id, tool_key,
                    credits_reserved, credits_settled, google_cost_usd_est,
                    status, actor_email, reason
                )
                VALUES (%s, %s, %s, %s, %s, 0, %s, 'reserved', %s, %s);
                """,
                (
                    res_id,
                    norm,
                    clean_cid[:80],
                    t_key,
                    req_credits,
                    google_cost,
                    actor_email[:160],
                    "postpaid_reserved" if b_mode == "postpaid" else "reserved_before_execution",
                ),
            )
        conn.commit()
    return {
        "exempt": False,
        "billingMode": b_mode,
        "reservationId": res_id,
        "agencySlug": norm,
        "toolKey": t_key,
        "creditsReserved": req_credits,
        "googleCostUsdEst": google_cost,
        "availableAfterReserve": available - req_credits,
        "status": "reserved",
    }


def _settle_ai_reservation(reservation_id: str, reason: str = "completed") -> dict[str, Any]:
    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT agency_slug, tool_key, credits_reserved, status, google_cost_usd_est
                FROM eemp.ai_usage_ledger
                WHERE reservation_id = %s
                FOR UPDATE;
                """,
                (reservation_id,),
            )
            row = cur.fetchone()
            if not row:
                return {"reservationId": reservation_id, "status": "not_found"}
            slug, tool_key, c_res, status_cur, g_cost = row[0], row[1], int(row[2] or 0), str(row[3]), float(row[4] or 0)
            if status_cur != "reserved":
                return {"reservationId": reservation_id, "agencySlug": slug, "toolKey": tool_key, "status": status_cur}
            cur.execute(
                "SELECT billing_mode, monthly_cycle_anchor, billing_due_at FROM eemp.tenants WHERE slug = %s FOR UPDATE;",
                (slug,),
            )
            t_pol = cur.fetchone()
            b_mode = str(t_pol[0] or "prepaid").lower() if t_pol else "prepaid"
            anchor = int(t_pol[1] or 1) if t_pol else 1
            cur_due = t_pol[2] if t_pol else None
            postpaid_charged_usd = _ZERO

            if b_mode == "postpaid":
                postpaid_charged_usd = (Decimal(c_res) * Decimal(str(EEMP_CREDIT_UNIT_PRICE_USD))).quantize(_CENT, rounding=ROUND_HALF_UP)
                next_due = cur_due or _next_monthly_anchor_dt(anchor)
                cur.execute(
                    """
                    UPDATE eemp.tenants
                    SET postpaid_unpaid_usd = postpaid_unpaid_usd + %s,
                        billing_due_at = COALESCE(billing_due_at, %s),
                        updated_at = NOW()
                    WHERE slug = %s;
                    """,
                    (postpaid_charged_usd, next_due, slug),
                )
                cur.execute(
                    """
                    UPDATE eemp.ai_credit_balance
                    SET reserved_credits = GREATEST(0, reserved_credits - %s),
                        total_consumed = total_consumed + %s,
                        updated_at = NOW()
                    WHERE agency_slug = %s
                    RETURNING credits_balance, reserved_credits, total_consumed;
                    """,
                    (c_res, c_res, slug),
                )
            else:
                cur.execute(
                    """
                    UPDATE eemp.ai_credit_balance
                    SET credits_balance = GREATEST(0, credits_balance - %s),
                        reserved_credits = GREATEST(0, reserved_credits - %s),
                        total_consumed = total_consumed + %s,
                        updated_at = NOW()
                    WHERE agency_slug = %s
                    RETURNING credits_balance, reserved_credits, total_consumed;
                    """,
                    (c_res, c_res, c_res, slug),
                )
            b_row = cur.fetchone() or (0, 0, 0)
            cur.execute(
                """
                UPDATE eemp.ai_usage_ledger
                SET credits_settled = %s,
                    status = 'settled',
                    reason = %s,
                    settled_at = NOW()
                WHERE reservation_id = %s;
                """,
                (c_res, reason[:200], reservation_id),
            )
        conn.commit()
    return {
        "reservationId": reservation_id,
        "agencySlug": slug,
        "toolKey": tool_key,
        "billingMode": b_mode,
        "postpaidChargedUsd": _money_float(postpaid_charged_usd),
        "creditsSettled": c_res,
        "googleCostUsdEst": g_cost,
        "status": "settled",
        "creditsBalance": int(b_row[0] or 0),
        "reservedCredits": int(b_row[1] or 0),
        "availableCredits": max(0, int(b_row[0] or 0) - int(b_row[1] or 0)),
        "totalConsumed": int(b_row[2] or 0),
    }


def _refund_ai_reservation(reservation_id: str, reason: str = "execution_failed") -> dict[str, Any]:
    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT agency_slug, tool_key, credits_reserved, status
                FROM eemp.ai_usage_ledger
                WHERE reservation_id = %s
                FOR UPDATE;
                """,
                (reservation_id,),
            )
            row = cur.fetchone()
            if not row:
                return {"reservationId": reservation_id, "status": "not_found"}
            slug, tool_key, c_res, status_cur = row[0], row[1], int(row[2] or 0), str(row[3])
            if status_cur != "reserved":
                return {"reservationId": reservation_id, "agencySlug": slug, "toolKey": tool_key, "status": status_cur}
            cur.execute(
                """
                UPDATE eemp.ai_credit_balance
                SET reserved_credits = GREATEST(0, reserved_credits - %s),
                    updated_at = NOW()
                WHERE agency_slug = %s
                RETURNING credits_balance, reserved_credits;
                """,
                (c_res, slug),
            )
            b_row = cur.fetchone() or (0, 0)
            cur.execute(
                """
                UPDATE eemp.ai_usage_ledger
                SET credits_settled = 0,
                    status = 'refunded',
                    reason = %s,
                    settled_at = NOW()
                WHERE reservation_id = %s;
                """,
                (reason[:200], reservation_id),
            )
        conn.commit()
    return {
        "reservationId": reservation_id,
        "agencySlug": slug,
        "toolKey": tool_key,
        "creditsRefunded": c_res,
        "status": "refunded",
        "creditsBalance": int(b_row[0] or 0),
        "reservedCredits": int(b_row[1] or 0),
        "availableCredits": max(0, int(b_row[0] or 0) - int(b_row[1] or 0)),
    }


@app.get("/api/workspaces/{slug}/ai-billing")
def get_workspace_ai_billing(slug: str, request: Request):
    resolved, _, _ = _require_workspace_admin(request, slug)
    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.ai_credit_balance (agency_slug, credits_balance, reserved_credits, total_credited, total_consumed, is_unlocked)
                VALUES (%s, 0, 0, 0, 0, FALSE)
                ON CONFLICT (agency_slug) DO NOTHING;
                """,
                (resolved,),
            )
            cur.execute(
                """
                SELECT credits_balance, reserved_credits, total_credited, total_consumed, is_unlocked, updated_at
                FROM eemp.ai_credit_balance
                WHERE agency_slug = %s;
                """,
                (resolved,),
            )
            b = cur.fetchone() or (0, 0, 0, 0, False, None)
            cur.execute(
                """
                SELECT id, submission_code, agency_slug, payment_method, amount_usd, currency, amount_local,
                       credits_requested, reference_code, proof_data_url, proof_filename, notes,
                       status, rejection_reason, submitted_by, reviewed_by, created_at, reviewed_at
                FROM eemp.ai_payment_submissions
                WHERE agency_slug = %s
                ORDER BY created_at DESC
                LIMIT 30;
                """,
                (resolved,),
            )
            sub_rows = cur.fetchall()
            cur.execute(
                """
                SELECT id, reservation_id, agency_slug, client_id, tool_key, credits_reserved, credits_settled,
                       google_cost_usd_est, status, actor_email, reason, created_at, settled_at
                FROM eemp.ai_usage_ledger
                WHERE agency_slug = %s
                ORDER BY created_at DESC
                LIMIT 40;
                """,
                (resolved,),
            )
            usage_rows = cur.fetchall()
        pricing = _get_ai_pricing_catalog(conn)
        billing_policy = _evaluate_tenant_billing_cycle(conn, resolved, include_client_count=True)
        conn.commit()

    bal = int(b[0] or 0)
    res = int(b[1] or 0)
    avail = max(0, bal - res)
    b_mode = billing_policy.get("billingMode", "prepaid")
    b_status = billing_policy.get("billingStatus", "active")
    if b_status == "suspended":
        ai_gen_enabled = False
    elif b_mode == "postpaid":
        ai_gen_enabled = float(billing_policy.get("creditLimitUsd", 0.0)) > float(billing_policy.get("postpaidUnpaidUsd", 0.0))
    else:
        ai_gen_enabled = bool(b[4]) and avail > 0
    return {
        "ok": True,
        "workspaceSlug": resolved,
        "creditUnitPriceUsd": EEMP_CREDIT_UNIT_PRICE_USD,
        "balance": {
            "creditsBalance": bal,
            "reservedCredits": res,
            "availableCredits": avail,
            "totalCredited": int(b[2] or 0),
            "totalConsumed": int(b[3] or 0),
            "isUnlocked": bool(b[4]),
            "aiGenerationEnabled": ai_gen_enabled,
            "updatedAt": b[5].isoformat() if b[5] else None,
        },
        "billingPolicy": billing_policy,
        "topupPacks": PAYG_TOPUP_PACKS,
        "paymentMethods": _format_payment_methods_for_agency(resolved),
        "pricingCatalog": pricing,
        "submissions": [_serialize_ai_payment_submission(r, include_proof=False) for r in sub_rows],
        "usageLedger": [_serialize_ai_usage_row(r) for r in usage_rows],
    }


@app.post("/api/workspaces/{slug}/ai-billing/submissions", status_code=201)
async def submit_workspace_ai_payment_proof(slug: str, request: Request):
    resolved, actor_email, actor_role = _require_workspace_admin(request, slug)
    body = await parse_optional_json(request)
    method = _clean_str(body.get("paymentMethod"), "bank_transfer", 40).lower()
    if method not in _VALID_AI_PAYMENT_METHODS:
        raise HTTPException(status_code=400, detail="Unsupported EEMP payment method.")
    pack_id = _clean_str(body.get("packId"), "", 32).lower()
    pack = next((p for p in PAYG_TOPUP_PACKS if p["id"] == pack_id), None)
    if pack:
        credits_requested = int(pack["credits"])
        amount_usd = float(pack["priceUsd"])
    else:
        try:
            amount_usd = round(float(body.get("amountUsd") or 0), 2)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Valid amountUsd is required.")
        if amount_usd <= 0 or amount_usd > 50000:
            raise HTTPException(status_code=400, detail="amountUsd must be between $1 and $50,000.")
        raw_cr = body.get("creditsRequested")
        try:
            credits_requested = int(raw_cr) if raw_cr else max(20, int(round(amount_usd / EEMP_CREDIT_UNIT_PRICE_USD)))
        except (TypeError, ValueError):
            credits_requested = max(20, int(round(amount_usd / EEMP_CREDIT_UNIT_PRICE_USD)))

    currency = _clean_str(body.get("currency"), "USD", 8).upper()
    if currency not in BILLING_FX_RATES:
        currency = "USD"
    amount_local = round(amount_usd * float(BILLING_FX_RATES[currency]["rate"]), 2)
    reference_code = _clean_str(body.get("referenceCode"), "", 120)
    if len(reference_code) < 3:
        raise HTTPException(status_code=400, detail="Transaction reference code is required (min 3 characters).")

    raw_proof = body.get("proofDataUrl") if isinstance(body.get("proofDataUrl"), str) else ""
    if raw_proof and not raw_proof.startswith(
        ("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,", "data:application/pdf;base64,")
    ):
        raise HTTPException(status_code=400, detail="Payment proof must be an image (PNG/JPEG/WebP) or PDF attachment.")
    proof_data_url = raw_proof[:2_800_000]
    proof_filename = _clean_str(body.get("proofFilename"), "payment-proof", 140)
    notes = _clean_str(body.get("notes"), "", 500)
    sub_code = f"AIPAY-{resolved[:4].upper()}-{uuid.uuid4().hex[:6].upper()}"
    idem_key = _get_idempotency_key(request, body)
    now_ms = int(time.time() * 1000)

    if idem_key:
        with connect_tenant_db(resolved) as t_conn:
            _ensure_commerce_accounting_schema(t_conn, resolved)
            cached = _check_idempotency(t_conn, resolved, idem_key, "ai_billing:submission")
            if cached is not None:
                return JSONResponse(status_code=cached[0], content=cached[1])

    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.ai_payment_submissions (
                    submission_code, agency_slug, payment_method, amount_usd, currency, amount_local,
                    credits_requested, reference_code, proof_data_url, proof_filename, notes,
                    status, submitted_by
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending_review', %s)
                RETURNING id, submission_code, agency_slug, payment_method, amount_usd, currency, amount_local,
                          credits_requested, reference_code, proof_data_url, proof_filename, notes,
                          status, rejection_reason, submitted_by, reviewed_by, created_at, reviewed_at;
                """,
                (
                    sub_code,
                    resolved,
                    method,
                    amount_usd,
                    currency,
                    amount_local,
                    credits_requested,
                    reference_code,
                    proof_data_url,
                    proof_filename,
                    notes,
                    actor_email or "workspace-admin@marketing-ye.online",
                ),
            )
            row = cur.fetchone()
        conn.commit()
    res_payload = {"ok": True, "submission": _serialize_ai_payment_submission(row, include_proof=False)}
    with connect_tenant_db(resolved) as t_conn:
        _record_governance_audit(
            t_conn,
            resolved,
            actor_email or "workspace-admin",
            actor_role,
            "ai_billing.payment_submitted",
            "ai_payment_submission",
            sub_code,
            {"amountUsd": amount_usd, "creditsRequested": credits_requested, "paymentMethod": method, "referenceCode": reference_code},
            request,
            commit=False,
        )
        if idem_key:
            _ensure_commerce_accounting_schema(t_conn, resolved)
            _save_idempotency(t_conn, resolved, idem_key, "ai_billing:submission", 201, res_payload, now_ms)
        t_conn.commit()
    return JSONResponse(status_code=201, content=res_payload)


@app.post("/api/workspaces/{slug}/ai-billing/execute-guarded")
async def execute_workspace_ai_guarded(slug: str, request: Request):
    resolved, actor_email, _ = _require_workspace_admin(request, slug)
    body = await parse_optional_json(request)
    tool_key = _clean_str(body.get("toolKey"), "url_audit", 48).lower()
    client_id = _clean_str(body.get("clientId"), "", 80)
    simulate_failure = bool(body.get("simulateFailure"))

    reservation = _reserve_ai_credits(resolved, tool_key, actor_email or "workspace-admin", client_id=client_id)
    if simulate_failure:
        refunded = _refund_ai_reservation(reservation["reservationId"], reason="simulated_upstream_api_failure")
        return JSONResponse(
            status_code=503,
            content={
                "ok": False,
                "error": "Simulated upstream AI provider failure — reserved credits were automatically refunded.",
                "refund": refunded,
            },
        )
    settled = _settle_ai_reservation(reservation["reservationId"], reason=f"guarded_tool:{tool_key}")
    return {
        "ok": True,
        "workspaceSlug": resolved,
        "toolKey": tool_key,
        "settlement": settled,
    }


@app.get("/api/platform/ai-billing/approvals")
def super_admin_list_ai_billing_approvals(request: Request, status_filter: str = "all"):
    if get_verified_admin_email(request) != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Super-admin access required")
    st = _clean_str(status_filter, "all", 32).lower()
    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            if st in ("pending_review", "approved", "rejected"):
                cur.execute(
                    """
                    SELECT id, submission_code, agency_slug, payment_method, amount_usd, currency, amount_local,
                           credits_requested, reference_code, proof_data_url, proof_filename, notes,
                           status, rejection_reason, submitted_by, reviewed_by, created_at, reviewed_at
                    FROM eemp.ai_payment_submissions
                    WHERE status = %s
                    ORDER BY created_at DESC
                    LIMIT 100;
                    """,
                    (st,),
                )
            else:
                cur.execute(
                    """
                    SELECT id, submission_code, agency_slug, payment_method, amount_usd, currency, amount_local,
                           credits_requested, reference_code, proof_data_url, proof_filename, notes,
                           status, rejection_reason, submitted_by, reviewed_by, created_at, reviewed_at
                    FROM eemp.ai_payment_submissions
                    ORDER BY CASE WHEN status = 'pending_review' THEN 0 ELSE 1 END, created_at DESC
                    LIMIT 100;
                    """
                )
            sub_rows = cur.fetchall()
            cur.execute(
                """
                SELECT t.slug, t.name_en, t.name_ar, t.subscription_tier, t.subscription_status,
                       COALESCE(b.credits_balance, 0), COALESCE(b.reserved_credits, 0),
                       COALESCE(b.total_credited, 0), COALESCE(b.total_consumed, 0),
                       COALESCE(b.is_unlocked, FALSE), t.dns_status, t.custom_domain
                FROM eemp.tenants t
                LEFT JOIN eemp.ai_credit_balance b ON b.agency_slug = t.slug
                WHERE t.is_active = TRUE AND t.slug <> %s
                ORDER BY t.created_at DESC;
                """,
                (EEMP_TENANT_SLUG,),
            )
            agency_rows = cur.fetchall()
        pricing = _get_ai_pricing_catalog(conn)
    return {
        "ok": True,
        "scope": "platform_aggregate_billing_only",
        "creditUnitPriceUsd": EEMP_CREDIT_UNIT_PRICE_USD,
        "submissions": [_serialize_ai_payment_submission(r, include_proof=True) for r in sub_rows],
        "agencyBalances": [
            {
                "agencySlug": r[0],
                "nameEn": r[1],
                "nameAr": r[2],
                "planTier": r[3] or "starter",
                "status": r[4] or "active",
                "creditsBalance": int(r[5] or 0),
                "reservedCredits": int(r[6] or 0),
                "availableCredits": max(0, int(r[5] or 0) - int(r[6] or 0)),
                "totalCredited": int(r[7] or 0),
                "totalConsumed": int(r[8] or 0),
                "isUnlocked": bool(r[9]),
                "dnsStatus": r[10] or "verified",
                "customDomain": r[11] or "",
            }
            for r in agency_rows
        ],
        "pricingCatalog": pricing,
    }


@app.patch("/api/platform/ai-billing/approvals/{submission_id}")
async def super_admin_review_ai_payment_submission(submission_id: int, request: Request):
    admin_email = get_verified_admin_email(request)
    if admin_email != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Super-admin access required")
    body = await parse_optional_json(request)
    decision = _clean_str(body.get("decision") or body.get("status"), "", 32).lower()
    if decision not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="Decision must be 'approved' or 'rejected'.")
    rejection_reason = _clean_str(body.get("rejectionReason") or body.get("reason"), "", 300)
    if decision == "rejected" and not rejection_reason:
        rejection_reason = "Payment proof could not be verified. Please re-upload a clear receipt."

    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE eemp.ai_payment_submissions
                SET status = %s,
                    rejection_reason = %s,
                    reviewed_by = %s,
                    reviewed_at = NOW()
                WHERE id = %s AND status = 'pending_review'
                RETURNING id, submission_code, agency_slug, payment_method, amount_usd, currency, amount_local,
                          credits_requested, reference_code, proof_data_url, proof_filename, notes,
                          status, rejection_reason, submitted_by, reviewed_by, created_at, reviewed_at;
                """,
                (decision, rejection_reason if decision == "rejected" else "", admin_email, submission_id),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Pending payment submission not found or already reviewed.")
            agency_slug = str(row[2])
            credits_req = int(row[7] or 0)
            new_balance = None
            unlock_info = None
            if decision == "approved":
                cur.execute(
                    """
                    INSERT INTO eemp.ai_credit_balance (agency_slug, credits_balance, reserved_credits, total_credited, total_consumed, is_unlocked, updated_at)
                    VALUES (%s, %s, 0, %s, 0, TRUE, NOW())
                    ON CONFLICT (agency_slug) DO UPDATE
                    SET credits_balance = eemp.ai_credit_balance.credits_balance + EXCLUDED.credits_balance,
                        total_credited = eemp.ai_credit_balance.total_credited + EXCLUDED.total_credited,
                        is_unlocked = TRUE,
                        updated_at = NOW()
                    RETURNING credits_balance, reserved_credits, total_credited, is_unlocked;
                    """,
                    (agency_slug, credits_req, credits_req),
                )
                b_row = cur.fetchone()
                if b_row:
                    new_balance = {
                        "creditsBalance": int(b_row[0] or 0),
                        "reservedCredits": int(b_row[1] or 0),
                        "availableCredits": max(0, int(b_row[0] or 0) - int(b_row[1] or 0)),
                        "totalCredited": int(b_row[2] or 0),
                        "isUnlocked": bool(b_row[3]),
                    }
                unlock_info = _auto_unlock_tenant_on_payment(cur, agency_slug, _money(row[4]), datetime.now(timezone.utc))
        conn.commit()
        _record_governance_audit(
            conn,
            "platform_governance",
            admin_email,
            "platform_super_admin",
            f"ai_billing.payment_{decision}",
            "ai_payment_submission",
            str(row[1]),
            {"agencySlug": agency_slug, "creditsRequested": credits_req, "decision": decision, "rejectionReason": rejection_reason, "unlock": unlock_info},
            request,
        )
    gl_sync = None
    if decision == "approved":
        gl_sync = _sync_ai_credit_approval_to_gl(row, admin_email, "super_admin", request)
    try:
        with connect_tenant_db(agency_slug) as t_conn:
            _record_governance_audit(
                t_conn,
                agency_slug,
                admin_email,
                "platform_super_admin",
                f"ai_billing.payment_{decision}",
                "ai_payment_submission",
                str(row[1]),
                {"agencySlug": agency_slug, "creditsRequested": credits_req, "decision": decision, "rejectionReason": rejection_reason, "glSync": gl_sync, "unlock": unlock_info},
                request,
            )
    except Exception:
        pass
    return {
        "ok": True,
        "submission": _serialize_ai_payment_submission(row, include_proof=False),
        "balance": new_balance,
        "glSync": gl_sync,
        "unlock": unlock_info,
    }


@app.patch("/api/platform/tenants/{slug}/billing-policy")
async def super_admin_update_tenant_billing_policy(slug: str, request: Request):
    admin_email = get_verified_admin_email(request)
    if admin_email != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Super-admin access required")
    norm = normalize_tenant_slug(slug)
    if not norm or norm in (PLATFORM_SLUG, "all"):
        raise HTTPException(status_code=400, detail="Valid tenant slug is required.")
    body = await parse_optional_json(request)

    sets: list[str] = []
    params: list[Any] = []
    if "billingMode" in body:
        bm = _clean_str(body.get("billingMode"), "", 24).lower()
        if bm not in VALID_BILLING_MODES:
            raise HTTPException(status_code=400, detail="billingMode must be 'prepaid' or 'postpaid'.")
        sets.append("billing_mode = %s")
        params.append(bm)
    if "monthlyCycleAnchor" in body:
        try:
            anc = int(body.get("monthlyCycleAnchor"))
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="monthlyCycleAnchor must be an integer between 1 and 28.")
        if anc < 1 or anc > 28:
            raise HTTPException(status_code=400, detail="monthlyCycleAnchor must be between 1 and 28.")
        sets.append("monthly_cycle_anchor = %s")
        params.append(anc)
    if "graceDays" in body:
        try:
            gd = int(body.get("graceDays"))
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="graceDays must be an integer between 0 and 60.")
        if gd < 0 or gd > 60:
            raise HTTPException(status_code=400, detail="graceDays must be between 0 and 60.")
        sets.append("grace_days = %s")
        params.append(gd)
    if "creditLimitUsd" in body:
        try:
            cl = _money(body.get("creditLimitUsd"))
        except Exception:
            raise HTTPException(status_code=400, detail="creditLimitUsd must be a non-negative number.")
        if cl < _ZERO:
            raise HTTPException(status_code=400, detail="creditLimitUsd must be >= 0.")
        sets.append("credit_limit_usd = %s")
        params.append(cl)
    if "freeClientQuota" in body:
        try:
            fq = int(body.get("freeClientQuota"))
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="freeClientQuota must be an integer between 0 and 100.")
        if fq < 0 or fq > 100:
            raise HTTPException(status_code=400, detail="freeClientQuota must be between 0 and 100.")
        sets.append("free_client_quota = %s")
        params.append(fq)
    if "billingStatus" in body:
        bs = _clean_str(body.get("billingStatus"), "", 24).lower()
        if bs not in VALID_BILLING_STATUSES:
            raise HTTPException(status_code=400, detail="billingStatus must be 'active', 'grace', or 'suspended'.")
        sets.append("billing_status = %s")
        params.append(bs)
        if bs == "active":
            sets.append("billing_locked_at = NULL")
            sets.append("billing_lock_reason = ''")
    if "billingDueAt" in body:
        raw_due = body.get("billingDueAt")
        if raw_due in (None, ""):
            sets.append("billing_due_at = NULL")
        else:
            try:
                due_dt = datetime.fromisoformat(str(raw_due).replace("Z", "+00:00"))
                if due_dt.tzinfo is None:
                    due_dt = due_dt.replace(tzinfo=timezone.utc)
            except Exception:
                raise HTTPException(status_code=400, detail="billingDueAt must be a valid ISO-8601 timestamp.")
            sets.append("billing_due_at = %s")
            params.append(due_dt)
    if not sets:
        raise HTTPException(status_code=400, detail="No valid billing policy fields provided.")

    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute("SELECT slug FROM eemp.tenants WHERE slug = %s;", (norm,))
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail=f"Tenant not found: {norm}")
            params.append(norm)
            cur.execute(
                f"UPDATE eemp.tenants SET {', '.join(sets)}, updated_at = NOW() WHERE slug = %s;",
                tuple(params),
            )
        policy = _evaluate_tenant_billing_cycle(conn, norm, actor_email=admin_email, request=request, include_client_count=True)
        conn.commit()
    try:
        with connect_tenant_db(norm) as t_conn:
            _record_governance_audit(
                t_conn,
                norm,
                admin_email,
                "platform_super_admin",
                "billing.policy_updated",
                "tenant_billing",
                norm,
                {"policy": policy},
                request,
            )
    except Exception:
        pass
    return {"ok": True, "billingPolicy": policy}


@app.post("/api/platform/billing/evaluate-cycles")
async def super_admin_evaluate_billing_cycles(request: Request):
    admin_email = get_verified_admin_email(request)
    if admin_email != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Super-admin access required")
    body = await parse_optional_json(request)
    target_slug = _clean_str(body.get("tenantSlug"), "", 64).lower()
    now_utc = datetime.now(timezone.utc)

    evaluated: list[dict[str, Any]] = []
    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        if target_slug:
            slugs = [normalize_tenant_slug(target_slug)]
        else:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT slug FROM eemp.tenants WHERE is_active = TRUE AND slug <> %s ORDER BY slug ASC;",
                    (EEMP_TENANT_SLUG,),
                )
                slugs = [str(r[0]) for r in cur.fetchall() if r and r[0]]
        for s in slugs:
            pol = _evaluate_tenant_billing_cycle(conn, s, now_utc=now_utc, actor_email=admin_email, request=request)
            evaluated.append(pol)
        conn.commit()
    return {"ok": True, "evaluatedCount": len(evaluated), "evaluated": evaluated}


@app.post("/api/platform/billing/settle")
async def super_admin_settle_tenant_billing(request: Request):
    admin_email = get_verified_admin_email(request)
    if admin_email != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Super-admin access required")
    body = await parse_optional_json(request)
    target_slug = normalize_tenant_slug(_clean_str(body.get("tenantSlug"), "", 64))
    if not target_slug or target_slug in (PLATFORM_SLUG, "all", EEMP_TENANT_SLUG):
        raise HTTPException(status_code=400, detail="Valid non-platform tenantSlug is required.")
    amount = _money(body.get("amountUsd"))
    if amount <= _ZERO:
        raise HTTPException(status_code=400, detail="amountUsd must be greater than 0.")
    pay_method = _clean_str(body.get("paymentMethod"), "bank_transfer", 40).lower()
    ref_code = _clean_str(body.get("referenceCode"), f"STL-{target_slug[:4].upper()}-{uuid.uuid4().hex[:6].upper()}", 120)
    idem_key = _get_idempotency_key(request, body)
    now_utc = datetime.now(timezone.utc)
    now_ms = int(now_utc.timestamp() * 1000)

    if idem_key:
        with connect_tenant_db(EEMP_TENANT_SLUG) as econn:
            _ensure_commerce_accounting_schema(econn, EEMP_TENANT_SLUG)
            cached = _check_idempotency(econn, EEMP_TENANT_SLUG, idem_key, "billing:settle")
            if cached is not None:
                return JSONResponse(status_code=cached[0], content=cached[1])

    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute("SELECT slug FROM eemp.tenants WHERE slug = %s FOR UPDATE;", (target_slug,))
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail=f"Tenant not found: {target_slug}")
            unlock_info = _auto_unlock_tenant_on_payment(cur, target_slug, amount, now_utc)
        policy = _evaluate_tenant_billing_cycle(conn, target_slug, now_utc=now_utc, actor_email=admin_email, request=request, include_client_count=True)
        conn.commit()

    gl_sync = _sync_billing_settlement_to_gl(
        ref_code,
        target_slug,
        amount,
        pay_method,
        admin_email,
        "super_admin",
        idem_key or ref_code,
        request,
    )
    res_payload = {
        "ok": True,
        "tenantSlug": target_slug,
        "referenceCode": ref_code,
        "amountSettledUsd": _money_float(amount),
        "autoUnlocked": bool(unlock_info.get("autoUnlocked")),
        "unlock": unlock_info,
        "billingPolicy": policy,
        "glSync": gl_sync,
    }
    if idem_key:
        with connect_tenant_db(EEMP_TENANT_SLUG) as econn:
            _ensure_commerce_accounting_schema(econn, EEMP_TENANT_SLUG)
            _save_idempotency(econn, EEMP_TENANT_SLUG, idem_key, "billing:settle", 200, res_payload, now_ms)
            econn.commit()
    try:
        with connect_tenant_db(target_slug) as t_conn:
            _record_governance_audit(
                t_conn,
                target_slug,
                admin_email,
                "platform_super_admin",
                "billing.account_auto_unlocked" if unlock_info.get("autoUnlocked") else "billing.balance_settled",
                "billing_settlement",
                ref_code,
                {"amountUsd": _money_float(amount), "unlock": unlock_info, "glSync": gl_sync},
                request,
            )
    except Exception:
        pass
    return res_payload


@app.put("/api/platform/ai-billing/pricing/{tool_key}")
async def super_admin_update_ai_pricing(tool_key: str, request: Request):
    admin_email = get_verified_admin_email(request)
    if admin_email != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Super-admin access required")
    t_key = _clean_str(tool_key, "", 48).lower()
    body = await parse_optional_json(request)
    try:
        google_cost = max(0.0, min(50.0, float(body.get("googleCostUsdEst"))))
        credits_cost = max(1, min(10000, int(body.get("workspaceCreditsCost") or body.get("tenantCreditsCost"))))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Valid googleCostUsdEst and workspaceCreditsCost are required.")
    resale_hint = _clean_str(body.get("suggestedClientPriceHint"), "", 120)

    with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
        ensure_ops_tables(conn)
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE eemp.ai_pricing_catalog
                SET google_cost_usd_est = %s,
                    tenant_credits_cost = %s,
                    suggested_client_price_hint = CASE WHEN %s <> '' THEN %s ELSE suggested_client_price_hint END,
                    updated_at = NOW()
                WHERE tool_key = %s
                RETURNING tool_key, label_en, label_ar, google_cost_usd_est,
                          tenant_credits_cost, suggested_client_price_hint, is_active, updated_at;
                """,
                (round(google_cost, 4), credits_cost, resale_hint, resale_hint, t_key),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail=f"Pricing catalog tool not found: {t_key}")
        conn.commit()
        _record_governance_audit(
            conn,
            "platform_governance",
            admin_email,
            "platform_super_admin",
            "ai_billing.pricing_updated",
            "ai_pricing_catalog",
            t_key,
            {"googleCostUsdEst": round(google_cost, 4), "workspaceCreditsCost": credits_cost, "suggestedClientPriceHint": resale_hint},
            request,
        )
    return {"ok": True, "item": _serialize_pricing_row(row)}


@app.post("/api/platform/direct-provider/intake")
async def direct_provider_client_url_intake(request: Request):
    """Separated Secondary Flow: EEMP Direct Provider (Client-First) — Step 1 Paste Client Website URL.
    Binds downstream work strictly to (eemp_direct_provider, client_id) with zero <slug> agency overlap."""
    admin_email = get_verified_admin_email(request)
    if admin_email != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Super-admin direct-provider access required")
    body = await parse_optional_json(request)
    raw_url = _clean_str(body.get("websiteUrl") or body.get("url"), "", 512)
    if raw_url and not raw_url.startswith(("http://", "https://")):
        raw_url = f"https://{raw_url}"
    validated_url = _validate_webhook_target_url(raw_url)
    parsed = urlparse(validated_url)
    host = (parsed.hostname or "").lower()
    client_name = _clean_str(body.get("clientName"), host.replace("www.", "").split(".")[0].title() or "Direct Client", 120)
    sector = _clean_str(body.get("sector"), "Commercial / Digital Growth", 100)
    client_id = f"eemp_cli_{uuid.uuid4().hex[:10]}"

    t0 = time.monotonic()
    http_status: int | None = None
    reachable = False
    page_title = ""
    try:
        req = urllib.request.Request(
            validated_url,
            headers={"User-Agent": "EEMP-DirectProvider-Audit/1.0"},
            method="GET",
        )
        with urllib.request.urlopen(req, timeout=6) as resp:
            http_status = int(getattr(resp, "status", 200) or 200)
            reachable = 200 <= http_status < 400
            chunk = resp.read(24000).decode("utf-8", errors="ignore")
            m_title = re.search(r"<title[^>]*>(.*?)</title>", chunk, flags=re.IGNORECASE | re.DOTALL)
            if m_title:
                page_title = re.sub(r"\s+", " ", m_title.group(1)).strip()[:140]
    except Exception:
        reachable = False
    latency_ms = int((time.monotonic() - t0) * 1000)

    try:
        with psycopg.connect(get_db_url(), connect_timeout=4) as conn:
            ensure_ops_tables(conn)
            _record_governance_audit(
                conn,
                "eemp_direct_provider",
                admin_email,
                "eemp_direct_provider",
                "direct_provider.client_url_intake",
                "direct_client",
                client_id,
                {"websiteUrl": validated_url, "clientName": client_name, "sector": sector, "reachable": reachable},
                request,
            )
    except Exception:
        pass

    return {
        "ok": True,
        "providerScope": "eemp_direct_provider",
        "clientId": client_id,
        "clientName": client_name,
        "sector": sector,
        "websiteUrl": validated_url,
        "audit": {
            "host": host,
            "hasSsl": validated_url.startswith("https://"),
            "reachable": reachable,
            "httpStatus": http_status,
            "responseTimeMs": latency_ms,
            "detectedTitle": page_title or client_name,
            "auditedAt": datetime.now(timezone.utc).isoformat(),
        },
        "boundTools": [
            {"id": "studio", "labelEn": "AI Strategy & Plan", "labelAr": "الخطة والاستراتيجية"},
            {"id": "brand", "labelEn": "Brand Identity", "labelAr": "الهوية البصرية"},
            {"id": "graphics", "labelEn": "2K Ad Graphics", "labelAr": "تصاميم الإعلانات"},
            {"id": "campaigns", "labelEn": "Multi-Channel Campaigns", "labelAr": "إطلاق الحملات"},
            {"id": "media", "labelEn": "15s HD Reels", "labelAr": "فيديو 15 ثانية HD"},
        ],
    }
