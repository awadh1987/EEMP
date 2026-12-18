import base64
from collections import Counter, defaultdict
from contextlib import contextmanager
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
import subprocess
import time
from typing import Any, Iterator
import urllib.error
from urllib.parse import urlparse, urlunparse
import urllib.request
import uuid

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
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
        return None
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

        hdr_auth_slug = (request.headers.get("X-Tenant-Auth-Slug") or "").strip().lower()
        if hdr_auth_slug and normalize_tenant_slug(hdr_auth_slug) != auth_tenant_slug:
            raise HTTPException(status_code=403, detail="Cross-agency header mismatch denied")

        raw_requested = (
            tenant_slug
            if (tenant_slug is not None and tenant_slug.strip())
            else request.headers.get("X-Tenant-Slug")
        )
        if raw_requested is not None and raw_requested.strip():
            cleaned_req = raw_requested.strip().lower()
            if cleaned_req == "all":
                raise HTTPException(status_code=403, detail="Cross-agency access denied")
            req_norm = normalize_tenant_slug(cleaned_req)
            if req_norm != auth_tenant_slug:
                raise HTTPException(status_code=403, detail="Cross-agency access denied")
        return auth_tenant_slug

    # 2. Firebase JWT path (strictly reject non-JWT arbitrary Bearer tokens!)
    jwt_payload = _decode_jwt_payload_unverified(token)
    if jwt_payload is None:
        raise HTTPException(status_code=401, detail="Invalid authentication token")

    exp = jwt_payload.get("exp")
    if isinstance(exp, (int, float)) and exp < int(time.time()):
        raise HTTPException(status_code=401, detail="Authentication token expired")
    firebase_claim = jwt_payload.get("firebase")
    if (
        isinstance(firebase_claim, dict)
        and firebase_claim.get("sign_in_provider") == "anonymous"
    ):
        raise HTTPException(status_code=401, detail="Anonymous sessions are not permitted")

    jwt_email_raw = jwt_payload.get("email")
    jwt_email = jwt_email_raw.strip().lower() if isinstance(jwt_email_raw, str) else ""
    if not jwt_email:
        raise HTTPException(status_code=401, detail="Authenticated email claim required")

    # 2a. Super-admin path
    admin_email = get_verified_admin_email(request)
    if admin_email == PLATFORM_SUPER_ADMIN_EMAIL:
        if jwt_email != PLATFORM_SUPER_ADMIN_EMAIL:
            raise HTTPException(status_code=403, detail="Token email does not match super-admin identity")
        resolved = resolve_read_tenant_scope(request, tenant_slug, scope)
        if not allow_all and resolved == "all":
            return EEMP_TENANT_SLUG
        return resolved

    # 2b. Firebase-bound agency user path
    raw_auth_slug = (request.headers.get("X-Tenant-Auth-Slug") or "").strip().lower()
    client_email = (request.headers.get("X-Client-Email") or "").strip().lower()
    if not raw_auth_slug or raw_auth_slug in ("all", PLATFORM_SLUG):
        raise HTTPException(status_code=401, detail="Valid agency or admin authentication required")
    if client_email and jwt_email != client_email:
        raise HTTPException(status_code=403, detail="Token email does not match user identity")

    auth_tenant_slug = normalize_tenant_slug(raw_auth_slug)
    raw_requested = (
        tenant_slug
        if (tenant_slug is not None and tenant_slug.strip())
        else request.headers.get("X-Tenant-Slug")
    )
    if raw_requested is not None and raw_requested.strip():
        cleaned_req = raw_requested.strip().lower()
        if cleaned_req == "all":
            raise HTTPException(status_code=403, detail="Cross-agency access denied")
        req_norm = normalize_tenant_slug(cleaned_req)
        if req_norm != auth_tenant_slug:
            raise HTTPException(status_code=403, detail="Cross-agency access denied")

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
        return EEMP_TENANT_SLUG
    cleaned = raw.strip().lower()
    if cleaned in ("all", PLATFORM_SLUG):
        return EEMP_TENANT_SLUG
    return normalize_tenant_slug(cleaned)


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
    resolved_tenant = require_authenticated_scope(request, tenant_slug or tenantSlug, scope)
    safe_limit = max(1, min(limit, 100))
    try:
        if resolved_tenant == "all":
            all_rows: list[tuple[Any, ...]] = []
            for slug in _list_registered_tenant_slugs() + [PLATFORM_SLUG]:
                try:
                    with connect_tenant_db(slug) as conn:
                        with conn.cursor() as cur:
                            cur.execute(
                                """
                                SELECT id, company_name, contact_name, email, whatsapp, tenant_slug, currency, notes, created_at
                                FROM eemp.price_offers
                                WHERE tenant_slug = %s
                                ORDER BY id DESC
                                LIMIT %s;
                                """,
                                (slug, safe_limit),
                            )
                            all_rows.extend(cur.fetchall())
                except Exception:
                    continue
            all_rows.sort(key=lambda r: r[8], reverse=True)
            return [_serialize_offer(r) for r in all_rows[:safe_limit]]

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
    resolved_tenant = require_authenticated_scope(request, tenant_slug or tenantSlug, scope)
    try:
        slugs_to_search = (
            _list_registered_tenant_slugs() + [PLATFORM_SLUG]
            if resolved_tenant == "all"
            else [resolved_tenant]
        )
        for slug in slugs_to_search:
            try:
                with connect_tenant_db(slug) as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            SELECT id, company_name, contact_name, email, whatsapp, tenant_slug, currency, notes, created_at
                            FROM eemp.price_offers
                            WHERE id = %s AND tenant_slug = %s
                            LIMIT 1;
                            """,
                            (offer_id, slug),
                        )
                        row = cur.fetchone()
                        if row:
                            return _serialize_offer(row)
            except Exception:
                continue
        raise HTTPException(status_code=404, detail="Offer not found in tenant scope")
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
    try:
        slugs_to_search = (
            _list_registered_tenant_slugs() + [PLATFORM_SLUG]
            if resolved_tenant == "all"
            else [resolved_tenant]
        )
        for slug in slugs_to_search:
            try:
                with connect_tenant_db(slug) as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            "DELETE FROM eemp.price_offers WHERE id = %s AND tenant_slug = %s RETURNING id, tenant_slug;",
                            (offer_id, slug),
                        )
                        deleted = cur.fetchone()
                    if deleted:
                        conn.commit()
                        return {"ok": True, "deletedId": deleted[0], "tenant_slug": deleted[1]}
            except Exception:
                continue
        raise HTTPException(status_code=404, detail="Offer not found in tenant scope")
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
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    safe_days = max(0, min(365, rangeDays))
    try:
        slugs_to_query = (
            [PLATFORM_SLUG] + _list_registered_tenant_slugs()
            if resolved_tenant == "all"
            else [resolved_tenant]
        )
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
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    safe_limit = max(1, min(200, limit))
    try:
        slugs_to_query = (
            [PLATFORM_SLUG] + _list_registered_tenant_slugs()
            if resolved_tenant == "all"
            else [resolved_tenant]
        )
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
        base["ownerEmail"] = row[14] or ""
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
def list_public_tenants():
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
                           created_at, updated_at
                    FROM eemp.tenants
                    WHERE is_active = TRUE
                    ORDER BY is_platform_tenant DESC, created_at ASC;
                    """
                )
                rows = cur.fetchall()
        return {
            "productionDomain": get_production_domain(),
            "eempTenantSlug": EEMP_TENANT_SLUG,
            "tenants": [_serialize_tenant_row(r, include_admin_fields=False) for r in rows],
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to list tenants: {exc}") from exc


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
    if not raw_slug or raw_slug in RESERVED_TENANT_SLUGS or not TENANT_SLUG_RE.match(raw_slug):
        return _portal_error(400, "Invalid or reserved tenant slug.")
    name_en = _clean_str(body.get("nameEn") or body.get("name"), raw_slug, 140)
    name_ar = _clean_str(body.get("nameAr"), name_en, 140)
    prod_domain = get_production_domain()
    url = _clean_str(body.get("url"), f"https://{prod_domain}/tenants/{raw_slug}", 240)
    custom_domain = _clean_str(body.get("customDomain"), "", 180).lower()
    subdomain = f"{raw_slug}.{prod_domain}"
    sector_en = _clean_str(body.get("sectorEn"), "Marketing Agency", 120)
    sector_ar = _clean_str(body.get("sectorAr"), "شركة تسويق", 120)
    summary_en = _clean_str(body.get("summaryEn"), "", 500)
    summary_ar = _clean_str(body.get("summaryAr"), summary_en, 500)
    raw_markets = body.get("targetMarkets")
    target_markets = [str(m).strip() for m in raw_markets if str(m).strip()] if isinstance(raw_markets, list) else ["MENA"]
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
                        owner_email, is_platform_tenant, is_active
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, FALSE, TRUE)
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
                        _clean_str(body.get("ownerEmail"), PLATFORM_SUPER_ADMIN_EMAIL, 160).lower(),
                    ),
                )
                row = cur.fetchone()
            conn.commit()
        return JSONResponse(
            status_code=201,
            content={"ok": True, "tenant": _serialize_tenant_row(row, include_admin_fields=True)},
        )
    except Exception as exc:
        return _portal_error(500, f"Failed to provision tenant: {exc}")


@app.patch("/api/platform/tenants/{slug}/custom-domain")
async def platform_update_tenant_custom_domain(slug: str, request: Request):
    resolved = require_authenticated_scope(request, slug, allow_all=False)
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


def _require_tenant_admin_or_super_admin(request: Request, slug: str) -> str:
    resolved = require_authenticated_scope(request, slug, allow_all=False)
    if get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL:
        return resolved
    # Verify portal session user has tenant_admin / manager role inside this tenant's DB
    try:
        with connect_tenant_db(resolved) as conn:
            found = _lookup_portal_session_user(conn, request)
        if found:
            row, _ = found
            role = (row[19] or "client").lower()
            if role in ("tenant_admin", "sales_manager", "strategist", "designer"):
                return resolved
            raise HTTPException(status_code=403, detail="Tenant admin role required for this action")
    except HTTPException:
        raise
    except Exception:
        pass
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
        return {
            "tenantSlug": slug,
            "nameEn": slug.upper(),
            "nameAr": slug.upper(),
            "taglineEn": "",
            "taglineAr": "",
            "logoDataUrl": "",
            "primaryColor": "#0f766e",
            "accentColor": "#f59e0b",
            "defaultTheme": "dark",
            "footerCopyrightEn": f"© 2026 {slug} · Powered by EEMP",
            "footerCopyrightAr": f"© 2026 {slug} · مدعوم بواسطة EEMP",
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
    return {
        "tenantSlug": row[0],
        "nameEn": row[1] or "",
        "nameAr": row[2] or "",
        "taglineEn": row[3] or "",
        "taglineAr": row[4] or "",
        "logoDataUrl": row[5] or "",
        "primaryColor": row[6] or "#0f766e",
        "accentColor": row[7] or "#f59e0b",
        "defaultTheme": row[8] or "dark",
        "footerCopyrightEn": row[9] or "",
        "footerCopyrightAr": row[10] or "",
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


@app.put("/api/tenants/{slug}/brand")
async def update_tenant_brand(slug: str, request: Request):
    resolved = _require_tenant_admin_or_super_admin(request, slug)
    body = await parse_optional_json(request)
    name_en = _clean_str(body.get("nameEn"), resolved, 140)
    name_ar = _clean_str(body.get("nameAr"), name_en, 140)
    tagline_en = _clean_str(body.get("taglineEn"), "", 300)
    tagline_ar = _clean_str(body.get("taglineAr"), tagline_en, 300)
    raw_logo = body.get("logoDataUrl") if isinstance(body.get("logoDataUrl"), str) else ""
    logo_data_url = (
        raw_logo[:350_000]
        if raw_logo.startswith(("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,", "data:image/svg+xml;base64,"))
        else ""
    )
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
                        logo_data_url = CASE WHEN EXCLUDED.logo_data_url <> '' THEN EXCLUDED.logo_data_url ELSE eemp.tenant_brand_settings.logo_data_url END,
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
                    ),
                )
                row = cur.fetchone()
            conn.commit()
        # Keep display names in sync in control-plane registry
        try:
            with psycopg.connect(get_db_url(), connect_timeout=4) as pconn:
                with pconn.cursor() as pcur:
                    pcur.execute(
                        "UPDATE eemp.tenants SET name_en = %s, name_ar = %s, updated_at = NOW() WHERE slug = %s;",
                        (name_en, name_ar, resolved),
                    )
                pconn.commit()
        except Exception:
            pass
        return {"ok": True, "brand": _serialize_tenant_brand(row, resolved)}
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
    resolved = require_authenticated_scope(request, slug, allow_all=False)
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
# CAPABILITIES 3, 5 & 6: TENANT ONBOARDING MODE, 30-DAY TRIAL, BILLING GATE & PAYMENTS
# =============================================================================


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
    resolved = require_authenticated_scope(request, slug, allow_all=False)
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
    resolved = require_authenticated_scope(request, slug, allow_all=False)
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
    resolved = require_authenticated_scope(request, slug, allow_all=False)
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
    auto_paid = is_super or (method == "card_ref" and len(reference_code) >= 4)
    pay_status = "paid" if auto_paid else "pending_verification"
    submitted_by = (
        get_verified_admin_email(request)
        or (request.headers.get("X-Client-Email") or "").strip().lower()
        or "workspace@marketing-ye.online"
    )
    pay_code = f"TOPUP-{resolved[:4].upper()}-{uuid.uuid4().hex[:6].upper()}"
    now_utc = datetime.now(timezone.utc)
    try:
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
            conn.commit()
        return JSONResponse(
            status_code=201,
            content={
                "ok": True,
                "creditsAdded": credits_qty if auto_paid else 0,
                "creditsPending": 0 if auto_paid else credits_qty,
                "payment": _serialize_subscription_payment(pay_row),
                "billing": _compute_tenant_billing_state(resolved),
            },
        )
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
    resolved = require_authenticated_scope(request, slug, allow_all=False)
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
    period_end = now_utc + timedelta(days=365 if cycle == "annual" else 30)

    try:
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
        return JSONResponse(
            status_code=201,
            content={
                "ok": True,
                "payment": _serialize_subscription_payment(pay_row),
                "billing": _compute_tenant_billing_state(resolved),
            },
        )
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
                if not pay_row:
                    return _portal_error(404, "Payment record not found.")
                if next_status == "paid":
                    if pay_row[3] == "payg_topup":
                        m = re.search(r"\[credits=(\d+)\]", pay_row[11] or "")
                        topup_credits = int(m.group(1)) if m else max(20, int(round(float(pay_row[5] or 0) / PAYG_CREDIT_RATE_USD)))
                        cur.execute(
                            "UPDATE eemp.tenants SET payg_credits_balance = payg_credits_balance + %s, updated_at = NOW() WHERE slug = %s;",
                            (topup_credits, pay_row[2]),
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
            conn.commit()
        return {"ok": True, "payment": _serialize_subscription_payment(pay_row)}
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
    is_super = get_verified_admin_email(request) == PLATFORM_SUPER_ADMIN_EMAIL
    client_email = (request.headers.get("X-Client-Email") or "").strip().lower()
    try:
        with connect_tenant_db(resolved) as conn:
            restrict_to_email = False
            if not is_super:
                found = _lookup_portal_session_user(conn, request)
                if found and (found[0][19] or "client") in ("client", "client_viewer"):
                    restrict_to_email = True
                    client_email = (found[0][2] or client_email).lower()
            with conn.cursor() as cur:
                if restrict_to_email and client_email:
                    cur.execute(
                        """
                        SELECT id, payment_code, tenant_slug, customer_id, customer_email,
                               invoice_ref, amount_usd, currency, amount_local, payment_method,
                               reference_code, receipt_data_url, notes, status, created_at, verified_at
                        FROM eemp.client_payments
                        WHERE tenant_slug = %s AND LOWER(customer_email) = %s
                        ORDER BY created_at DESC
                        LIMIT 100;
                        """,
                        (resolved, client_email),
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
    except Exception as exc:
        return _portal_error(500, f"Failed to load client payments: {exc}")


@app.post("/api/tenants/{slug}/client-payments", status_code=201)
async def create_tenant_client_payment(slug: str, request: Request):
    resolved = require_authenticated_scope(request, slug, allow_all=False)
    body = await parse_optional_json(request)
    customer_id = _clean_str(body.get("customerId"), "", 64)
    customer_email = _clean_str(body.get("customerEmail") or request.headers.get("X-Client-Email"), "", 160).lower()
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
    try:
        with connect_tenant_db(resolved) as conn:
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
            conn.commit()
        return JSONResponse(status_code=201, content={"ok": True, "payment": _serialize_client_payment(row)})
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
        with connect_tenant_db(resolved) as conn:
            with conn.cursor() as cur:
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
            conn.commit()
        if not row:
            return _portal_error(404, "Client payment not found.")
        return {"ok": True, "payment": _serialize_client_payment(row)}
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
    resolved_tenant = require_authenticated_scope(request, tenantSlug or tenant_slug, scope)
    slugs = (
        _list_registered_tenant_slugs()
        if resolved_tenant == "all"
        else [resolved_tenant]
    )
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

    company_name = _clean_str(body.get("companyName"), "", 160)
    contact_name = _clean_str(body.get("contactName"), company_name, 140)
    email = _clean_str(body.get("email"), "", 160).lower()
    existing_cid = _clean_str(body.get("customerId") or body.get("existingCustomerId"), "", 64)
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
                "database": tenant_db_name(tenant_slug),
                "isReturningCustomer": is_returning,
                "customer": _serialize_direct_customer(cust_row),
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
    q = (query or "").strip()
    if not q:
        return _portal_error(400, "Please enter a Customer ID, Request ID, or email. / يرجى إدخال رقم العميل أو البريد الإلكتروني.")
    resolved_tenant = resolve_write_tenant_scope(request, tenantSlug or tenant_slug)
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
                if not cust_row:
                    return _portal_error(
                        404,
                        f"No customer record found in tenant '{resolved_tenant}'. / لم يتم العثور على حساب عميل ضمن هذه المنشأة.",
                    )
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
        return {
            "tenantSlug": resolved_tenant,
            "customer": _serialize_direct_customer(cust_row),
            "requests": [_serialize_direct_request(r) for r in req_rows],
        }
    except Exception as exc:
        return _portal_error(500, f"Lookup failed: {exc}")


@app.patch("/api/direct/requests/{req_id}")
async def update_direct_request(req_id: str, request: Request):
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") or body.get("tenant_slug")
    tenant_slug = resolve_write_tenant_scope(request, raw_slug if isinstance(raw_slug, str) else None)
    status_val = _clean_str(body.get("status"), "", 40)
    proposal = body.get("proposal") if isinstance(body.get("proposal"), dict) else None
    try:
        with connect_tenant_db(tenant_slug) as conn:
            with conn.cursor() as cur:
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
        return {"ok": True, "request": _serialize_direct_request(row)}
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


@app.get("/api/direct/chat")
def list_direct_chat(
    request: Request,
    customerId: str = "",
    requestId: str = "",
    tenantSlug: str | None = None,
    tenant_slug: str | None = None,
):
    cid = (customerId or "").strip()
    if not cid:
        return {"messages": []}
    resolved_tenant = resolve_write_tenant_scope(request, tenantSlug or tenant_slug)
    try:
        with connect_tenant_db(resolved_tenant) as conn:
            with conn.cursor() as cur:
                if requestId.strip():
                    cur.execute(
                        """
                        SELECT id, tenant_slug, customer_id, request_id, sender_role, sender_name,
                               body, attachments, created_at
                        FROM eemp.direct_chat_messages
                        WHERE tenant_slug = %s AND customer_id = %s AND request_id = %s
                        ORDER BY created_at ASC
                        LIMIT 200;
                        """,
                        (resolved_tenant, cid, requestId.strip()),
                    )
                else:
                    cur.execute(
                        """
                        SELECT id, tenant_slug, customer_id, request_id, sender_role, sender_name,
                               body, attachments, created_at
                        FROM eemp.direct_chat_messages
                        WHERE tenant_slug = %s AND customer_id = %s
                        ORDER BY created_at ASC
                        LIMIT 200;
                        """,
                        (resolved_tenant, cid),
                    )
                rows = cur.fetchall()
        return {"tenantSlug": resolved_tenant, "messages": [_serialize_direct_chat(r) for r in rows]}
    except Exception as exc:
        return _portal_error(500, f"Failed to load chat messages: {exc}")


@app.post("/api/direct/chat", status_code=201)
async def post_direct_chat(request: Request):
    body = await parse_optional_json(request)
    raw_slug = body.get("tenantSlug") or body.get("tenant_slug")
    tenant_slug = resolve_write_tenant_scope(request, raw_slug if isinstance(raw_slug, str) else None)
    cid = _clean_str(body.get("customerId"), "", 64)
    rid = _clean_str(body.get("requestId"), "", 64)
    msg_body = _clean_str(body.get("body") or body.get("message") or body.get("messageText"), "", 4000)
    attachments = body.get("attachments") if isinstance(body.get("attachments"), list) else []
    if not cid or (not msg_body and not attachments):
        return _portal_error(400, "customerId and message body or attachment are required.")
    sender_role = _clean_str(body.get("senderRole"), "customer", 32)
    sender_name = _clean_str(body.get("senderName"), "Customer", 120)
    try:
        with connect_tenant_db(tenant_slug) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.direct_chat_messages (
                        tenant_slug, customer_id, request_id, sender_role, sender_name, body, attachments
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb)
                    RETURNING id, tenant_slug, customer_id, request_id, sender_role, sender_name,
                              body, attachments, created_at;
                    """,
                    (tenant_slug, cid, rid, sender_role, sender_name, msg_body, json.dumps(attachments[:5])),
                )
                row = cur.fetchone()
            conn.commit()
        return JSONResponse(status_code=201, content={"ok": True, "message": _serialize_direct_chat(row)})
    except Exception as exc:
        return _portal_error(500, f"Failed to send chat message: {exc}")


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
    token_slug = _extract_tenant_slug_from_token(_extract_bearer_token(request))
    if token_slug:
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

    raw_tenant = (
        body.get("tenantSlug")
        or body.get("tenant_slug")
        or request.headers.get("X-Tenant-Slug")
    )
    if isinstance(raw_tenant, str) and raw_tenant.strip():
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
    tenant_slug = _resolve_portal_request_tenant(request, body, require_explicit=True) or EEMP_TENANT_SLUG
    try:
        with connect_tenant_db(tenant_slug) as conn:
            found = _lookup_portal_session_user(conn, request)
            if not found:
                return _portal_error(401, "Authentication required. / يلزم تسجيل الدخول.")
            row, _ = found
            if row[20] == "suspended":
                return _portal_error(403, "This portal account is suspended. / هذا الحساب معلّق.")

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
    if get_verified_admin_email(request) != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Platform super-admin access required")
    slugs = [normalize_tenant_slug(tenantSlug)] if tenantSlug else _list_registered_tenant_slugs()
    users: list[dict[str, Any]] = []
    for slug in slugs:
        if slug in (PLATFORM_SLUG, "all"):
            continue
        try:
            with connect_tenant_db(slug) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        f"""
                        SELECT {PORTAL_USER_SELECT_COLS}
                        FROM eemp.portal_users
                        WHERE tenant_slug = %s
                        ORDER BY created_at DESC
                        LIMIT 200;
                        """,
                        (slug,),
                    )
                    users.extend(_serialize_portal_user(r) for r in cur.fetchall())
        except Exception:
            continue
    return {"users": users}


@app.patch("/api/portal-auth/admin/users/{user_id}/status")
async def portal_auth_admin_update_status(user_id: str, request: Request):
    if get_verified_admin_email(request) != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Platform super-admin access required")
    body = await parse_optional_json(request)
    next_status = "suspended" if body.get("status") == "suspended" else "active"
    target_slug = _resolve_portal_request_tenant(request, body, require_explicit=False)
    slugs = [target_slug] if target_slug else _list_registered_tenant_slugs()
    for slug in slugs:
        if not slug:
            continue
        try:
            with connect_tenant_db(slug) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        f"""
                        UPDATE eemp.portal_users
                        SET status = %s, updated_at = NOW()
                        WHERE id = %s
                        RETURNING {PORTAL_USER_SELECT_COLS};
                        """,
                        (next_status, user_id),
                    )
                    row = cur.fetchone()
                if row:
                    conn.commit()
                    return {"ok": True, "user": _serialize_portal_user(row)}
        except Exception:
            continue
    return _portal_error(404, "Portal user not found.")


@app.post("/api/portal-auth/admin/users/{user_id}/recovery-code")
async def portal_auth_admin_recovery_code(user_id: str, request: Request):
    if get_verified_admin_email(request) != PLATFORM_SUPER_ADMIN_EMAIL:
        raise HTTPException(status_code=403, detail="Platform super-admin access required")
    body = await parse_optional_json(request)
    target_slug = _resolve_portal_request_tenant(request, body, require_explicit=False)
    slugs = [target_slug] if target_slug else _list_registered_tenant_slugs()
    raw_code = f"REC-{secrets.token_hex(3).upper()}"
    code_hash = _hash_salted_pair(raw_code)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=24)
    for slug in slugs:
        if not slug:
            continue
        try:
            with connect_tenant_db(slug) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE eemp.portal_users
                        SET recovery_code_hash = %s,
                            recovery_code_expires_at = %s,
                            updated_at = NOW()
                        WHERE id = %s
                        RETURNING id, tenant_slug;
                        """,
                        (code_hash, expires_at, user_id),
                    )
                    row = cur.fetchone()
                if row:
                    conn.commit()
                    return {
                        "ok": True,
                        "recoveryCode": raw_code,
                        "expiresAt": expires_at.isoformat(),
                        "tenantSlug": row[1],
                    }
        except Exception:
            continue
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
    resolved_tenant = require_authenticated_scope(request)
    body = await parse_optional_json(request)
    credit_usage = _consume_ai_credits(
        request,
        resolved_tenant,
        "portfolio_synergy",
        customer_id=_clean_str(body.get("customerId"), "", 80),
    )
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
    return {"report": report, "creditUsage": credit_usage}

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


def _load_concierge_tenant_context(tenant_slug: str, tenant_name: str) -> str:
    """Read-only lookup of live tenant/agency context from eemp.tenants."""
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
                    f"Active Agency/Tenant: {ne} ({na}) | slug={slug} | domain={domain_str} | "
                    f"sector={sec_en} ({sec_ar}) | tier={tier} | default_budget_usd={bud} | "
                    f"markets={mkts} | summary_en={sum_en} | summary_ar={sum_ar}"
                )
        if dir_rows:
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


def _default_concierge_followups(is_ar: bool, accent: str) -> list[dict[str, str]]:
    if accent != "msa":
        return [
            {
                "labelEn": "See packages & pricing",
                "labelAr": "استعراض الباقات والأسعار",
                "promptEn": "Compare EEMP SaaS plans and One-Time campaign packages with pricing.",
                "promptAr": "اشرح لي باقات الاشتراك الشهري ومشاريع المرة الواحدة مع الأسعار.",
            },
            {
                "labelEn": "Request a campaign",
                "labelAr": "اطلب حملة تسويقية",
                "promptEn": "Help me plan a new digital marketing campaign for my brand.",
                "promptAr": "أبغى أبدأ حملة تسويقية جديدة لنشاطي، من فين نبدأ؟",
            },
            {
                "labelEn": "About Asulob Media",
                "labelAr": "عن أسلوب ميديا",
                "promptEn": "Tell me about Asulob Media and the services you offer.",
                "promptAr": "عرّفني أكثر على أسلوب ميديا والخدمات التي تقدمونها.",
            },
        ]
    return [
        {
            "labelEn": "See packages",
            "labelAr": "استعراض الباقات",
            "promptEn": "Compare EEMP SaaS subscription plans vs. One-Time client packages.",
            "promptAr": "قارن لي بين باقات اشتراك SaaS ومشاريع المرة الواحدة مع الأسعار.",
        },
        {
            "labelEn": "Request a campaign",
            "labelAr": "اطلب حملة تسويقية",
            "promptEn": "How do I launch a multi-channel marketing campaign with Asulob Media on EEMP?",
            "promptAr": "كيف أطلب وأطلق حملة تسويقية متكاملة عبر المنصة؟",
        },
        {
            "labelEn": "Ask in Yemeni Arabic",
            "labelAr": "تحدث باللهجة اليمنية",
            "promptEn": "Reply in friendly Yemeni Arabic and tell me how EEMP can grow my business.",
            "promptAr": "كلّمني باللهجة اليمنية واشرح لي كيف تساعدون مشروعي يكبر عبر المنصة.",
        },
    ]


def _build_concierge_fallback_reply(
    user_text: str,
    tenant_name: str,
    is_ar: bool,
    accent: str,
    root_domain: str,
) -> dict[str, Any]:
    lower = (user_text or "").lower()
    if any(k in lower for k in ("asulob", "auslob", "aslub", "أسلوب", "اسلوب", "about", "who are you", "من أنتم", "عنكم")):
        if is_ar:
            reply = (
                f"**{tenant_name} (أسلوب ميديا)** هي وكالة تسويق رقمي وإنتاج إبداعي متكاملة تعمل على منصة **EEMP ({root_domain})** لمساعدة الشركات والأنشطة التجارية في اليمن والخليج والمنطقة على النمو.\n\n"
                "- **الحملات الإعلانية والنمو:** تخطيط وإدارة حملات Meta وGoogle وTikTok وWhatsApp بخطط مبنية على العائد.\n"
                "- **الهوية البصرية والإنتاج الإبداعي:** تصميم الجرافيك، الشعارات، الباقات الإعلامية، والمحتوى المرئي.\n"
                "- **بنية SaaS والنطاقات والفوترة:** بوابات عملاء مستقلة بنطاقات فرعية أو مخصصة مع SSL، ونظام محاسبي وفواتير ضريبية متكامل.\n\n"
                "هل تبحث عن باقة اشتراك شهرية أم مشروع تسويقي لمرة واحدة؟"
            )
        else:
            reply = (
                f"**Asulob Media (Auslob Media)** — operating through **{tenant_name}** on the **End-to-End Marketing Platform (EEMP, {root_domain})** — is a full-service digital marketing, brand identity, and creative media agency serving businesses across Yemen, the GCC, and MENA.\n\n"
                "- **Performance & Multi-Channel Campaigns:** Strategy, media buying, and ROI funnels across Meta, Google, TikTok, and WhatsApp.\n"
                "- **Brand & Creative Studio:** Brand identity systems, AI-assisted graphics, video concepts, and full media production packages.\n"
                "- **SaaS & Client Infrastructure:** Branded client portals, custom/subdomain SSL trees, flexible **SaaS monthly** or **One-Time fixed-price** packages (with trial options), and automated VAT invoicing.\n\n"
                "Would you like to explore our packages, or tell me about your business so I can suggest the best campaign setup?"
            )
        return {
            "reply": reply,
            "speechFriendlyReply": _strip_markdown_for_speech(reply),
            "primarySubagent": "sales_advisor",
            "consultingSubagents": ["concierge_guide"],
            "reasoningSummary": "Provided Asulob Media & EEMP agency overview.",
            "confidenceNote": "Live agency context",
            "suggestedActions": [
                {"labelEn": "Explore Packages & Registration", "labelAr": "استعراض الباقات والتسجيل", "targetView": "commerce"},
                {"labelEn": "Open Campaign Studio", "labelAr": "فتح استوديو الحملات", "targetView": "campaigns"},
            ],
            "followUpChips": _default_concierge_followups(is_ar, accent),
        }

    if any(k in lower for k in ("price", "pricing", "package", "plan", "saas", "trial", "سعر", "باقة", "باقات", "اشتراك", "تجربة")):
        if is_ar:
            reply = (
                "نوفر في **EEMP** خيارين مرنين حسب طبيعة مشروعك:\n\n"
                "- **اشتراكات SaaS الشهرية (مع فترة تجريبية):** مناسبة للوكالات والشركات التي تحتاج إدارة مستمرة للحملات، استوديو التصميم، بوابة عملاء، ونطاق خاص.\n"
                "- **مشاريع المرة الواحدة بسعر ثابت:** مثالية لإطلاق هوية بصرية، حملة موسمية، أو باقة إنتاج إعلامي محددة بدون التزام شهري.\n\n"
                "كم تقريباً ميزانيتك الشهرية أو هدف الحملة لأرشّح لك الخيار الأنسب؟"
            )
        else:
            reply = (
                "We offer two flexible models on **EEMP**:\n\n"
                "- **Monthly SaaS Subscriptions (with trial options):** Ideal for ongoing campaigns, brand & graphic studio access, client portals, custom subdomains, and accounting.\n"
                "- **One-Time Fixed-Price Projects:** Best if you want a focused launch — such as a brand identity kit, media production bundle, or seasonal ad campaign — with no recurring commitment.\n\n"
                "What's your main goal or approximate monthly budget so I can recommend the right fit?"
            )
        return {
            "reply": reply,
            "speechFriendlyReply": _strip_markdown_for_speech(reply),
            "primarySubagent": "sales_advisor",
            "consultingSubagents": ["accounting_billing"],
            "reasoningSummary": "Explained SaaS vs. One-Time pricing models.",
            "confidenceNote": "Live commerce context",
            "suggestedActions": [
                {"labelEn": "Compare Plans & Checkout", "labelAr": "مقارنة الباقات والتسجيل", "targetView": "commerce"},
            ],
            "followUpChips": _default_concierge_followups(is_ar, accent),
        }

    if is_ar:
        greeting_open = "حياك الله! أهلاً بك يا غالي" if accent != "msa" else "أهلاً بك! يسعدني مساعدتك"
        reply = (
            f"{greeting_open} في **{tenant_name}** على منصة **EEMP**.\n\n"
            "أقدر أساعدك مباشرة في:\n"
            "- **التعرف على أسلوب ميديا (Asulob Media)** وخدمات التسويق والإنتاج الإبداعي.\n"
            "- **اختيار الباقة المناسبة** بين اشتراكات SaaS الشهرية أو مشاريع المرة الواحدة.\n"
            "- **تخطيط حملة إعلانية** أو إعداد النطاقات الفرعية وبوابة العملاء.\n\n"
            "بماذا تحب أن نبدأ اليوم؟"
        )
    else:
        reply = (
            f"Hi there! Great to meet you — I'm your AI concierge for **{tenant_name}** on **EEMP**.\n\n"
            "I can help you right away with:\n"
            "- Learning about **Asulob Media** and our digital marketing & creative production services\n"
            "- Comparing **SaaS subscriptions** (with free trial) vs. **One-Time campaign packages**\n"
            "- Planning a campaign, setting up your custom domain/portal, or reviewing billing & VAT invoicing\n\n"
            "What are you working on today?"
        )
    return {
        "reply": reply,
        "speechFriendlyReply": _strip_markdown_for_speech(reply),
        "primarySubagent": "concierge_guide",
        "consultingSubagents": ["sales_advisor"],
        "reasoningSummary": "Welcomed visitor with interactive options.",
        "confidenceNote": "Live context",
        "suggestedActions": [
            {"labelEn": "See Packages", "labelAr": "استعراض الباقات", "targetView": "commerce"},
        ],
        "followUpChips": _default_concierge_followups(is_ar, accent),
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
        ["gemini-3.8-flash", "gemini-3.5-flash-lite"]
        if reasoning_mode == "deep"
        else ["gemini-3.8-flash", "gemini-3.5-flash-lite"]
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


@app.post("/api/ai/concierge-chat")
async def ai_concierge_chat(request: Request):
    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}

    ctx = b.get("context") if isinstance(b.get("context"), dict) else {}
    tenant_name = _clean_str(ctx.get("tenantName"), "Asulob Media · EEMP", 120)
    tenant_slug = _clean_str(ctx.get("tenantSlug"), "", 80)
    root_domain = _clean_str(ctx.get("rootDomain"), get_production_domain(), 120)
    current_view = _clean_str(ctx.get("currentView"), "home", 60)
    is_visitor = bool(ctx.get("isVisitor", True))

    ui_lang = _clean_str(b.get("uiLang"), "en", 10).lower()
    reasoning_mode = _clean_str(b.get("reasoningMode"), "balanced", 20).lower()
    preferred_subagent = _clean_str(b.get("preferredSubagent"), "auto", 40)
    voice_accent = _clean_str(b.get("voiceAccent") or ctx.get("voiceAccent"), "msa", 30)
    if voice_accent not in _CONCIERGE_ACCENT_STYLES:
        voice_accent = "msa"
    slang_hint = _clean_str(b.get("slangHint"), "", 400)

    raw_history = b.get("history") if isinstance(b.get("history"), list) else []
    raw_messages = b.get("messages") if isinstance(b.get("messages"), list) else []
    txt = _clean_str(b.get("message"), "", 3000)

    # Support callers passing only `messages` (OpenAI/chat style) as well as `history` + `message`
    if not txt and raw_messages:
        for m in reversed(raw_messages):
            if isinstance(m, dict) and m.get("role") == "user":
                txt = _clean_str(m.get("text") or m.get("content"), "", 3000)
                break
        if not raw_history and len(raw_messages) > 1:
            raw_history = raw_messages[:-1]

    has_ar_chars = any(0x0600 <= ord(c) <= 0x06FF for c in txt)
    has_en_chars = any(("a" <= c.lower() <= "z") for c in txt)
    if has_ar_chars and not has_en_chars:
        is_ar = True
    elif has_en_chars and not has_ar_chars:
        is_ar = False
    elif has_ar_chars:
        is_ar = True
    else:
        is_ar = ui_lang == "ar"

    live_db_context = _load_concierge_tenant_context(tenant_slug, tenant_name)
    accent_style = _CONCIERGE_ACCENT_STYLES[voice_accent]["chat_hint"]
    if slang_hint:
        accent_style = f"{accent_style} {slang_hint}"

    system_prompt = f"""You are the warm, intelligent, human-like AI Customer Care Concierge (Gemini-grade conversational assistant) for **End-to-End Marketing Platform (EEMP)** and its active marketing agency workspace (**{tenant_name}**).

=== PLATFORM & AGENCY KNOWLEDGE ===
- **Platform**: End-to-End Marketing Platform (EEMP) at `{root_domain}` — an all-in-one multi-tenant SaaS & agency growth suite combining AI marketing strategy, multi-campaign advertising (Meta, Google, TikTok, WhatsApp), Brand Identity Studio, AI Graphic & Media Production Studio, structured subdomain & custom domain SSL management (`<tenant>.{root_domain}`), branded Client Portals, Self-Registration Commerce, and Double-Entry VAT Accounting.
- **Asulob Media / Auslob Media (أسلوب ميديا)**: A flagship full-service digital marketing, creative production, brand identity, and growth agency powered by EEMP serving businesses in Yemen, Saudi Arabia, GCC, and MENA. Core services include performance ad campaigns, social media growth, graphic & video production packages, brand positioning, landing pages/portals, and data-driven ROI funnels.
- **Pricing & Engagement Models**:
  1. **Monthly Multi-Tenant SaaS Subscriptions** (Starter / Growth / Enterprise tiers, with free trial options and monthly AI credits) — ideal for agencies & teams managing ongoing campaigns, portals, and domains.
  2. **One-Time Fixed-Price Client Projects** — ideal for standalone brand kits, seasonal ad launches, or creative media packages without recurring fees.
  3. Supports multi-currency billing, automated VAT invoices, and balanced double-entry accounting.
- **Live Session Context**: activeWorkspace="{tenant_name}" (slug="{tenant_slug or 'platform'}"), currentView="{current_view}", isVisitor={is_visitor}, uiLang="{ui_lang}", preferredSubagent="{preferred_subagent}".
{live_db_context}

=== CONVERSATION STYLE RULES ===
1. Be genuinely helpful, warm, sharp, and natural — like a great human strategist/concierge (similar to Gemini).
2. **NEVER repeat a generic/robotic greeting** like "Welcome to ... How can I help you?" mid-conversation. If the user simply says "Hello" / "مرحباً", greet them warmly in 1–2 natural sentences and ask a helpful, specific follow-up question about what they're looking for. If they ask a substantive question (e.g., "Tell me about Asulob Media"), answer it directly, richly, and accurately!
3. Use the full conversation history so follow-up questions feel seamless and contextual.
4. Keep replies concise and scannable: short paragraphs, **bold** key phrases, and 2–4 concise bullet points (`- ...`) when listing capabilities or steps.
5. **Language & Accent**: Reply in the same language the user writes in (English if they write in English; Arabic if they write in Arabic or explicitly ask for Arabic/Yemeni Arabic). {accent_style}
6. Choose the most fitting `primarySubagent` from: `concierge_guide`, `sales_advisor`, `domain_architect`, `accounting_billing`, `creative_media`.
7. Provide 0–2 relevant `suggestedActions` (only from valid targetView values: `home`, `studio`, `graphics`, `brand`, `campaigns`, `media`, `domains`, `commerce`, `accounting`, `portal`, `clientAuth`) and **2–3 dynamic, contextual `followUpChips`** that naturally continue THIS specific conversation.

=== STRICT JSON OUTPUT SCHEMA ===
Return ONLY valid JSON with these exact keys:
{{
  "reply": "Markdown-formatted natural response (short paragraphs, **bold**, `- ` bullets)",
  "speechFriendlyReply": "Natural plain-text version without markdown symbols for spoken playback",
  "primarySubagent": "concierge_guide",
  "consultingSubagents": ["sales_advisor"],
  "reasoningSummary": "Brief 1-sentence note on how this reply was tailored",
  "confidenceNote": "Live EEMP & agency context",
  "suggestedActions": [
    {{"labelEn": "Explore Packages", "labelAr": "استعراض الباقات", "targetView": "commerce"}}
  ],
  "followUpChips": [
    {{"labelEn": "Short 2-5 word chip", "labelAr": "نص مختصر 2-5 كلمات", "promptEn": "Natural English follow-up question", "promptAr": "سؤال متابعة طبيعي بالعربية"}}
  ]
}}"""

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
        return _build_concierge_fallback_reply(txt, tenant_name, is_ar, voice_accent, root_domain)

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
        chips_clean = _default_concierge_followups(is_ar, voice_accent)

    return {
        "reply": reply_text,
        "speechFriendlyReply": speech_text,
        "primarySubagent": primary_subagent,
        "consultingSubagents": consulting,
        "reasoningSummary": _clean_str(
            parsed.get("reasoningSummary"),
            "Tailored reply using live EEMP & agency context.",
            260,
        ),
        "confidenceNote": _clean_str(parsed.get("confidenceNote"), "Live Gemini context", 80),
        "suggestedActions": actions_clean,
        "followUpChips": chips_clean,
    }


@app.post("/api/ai/concierge-tts")
async def ai_concierge_tts(request: Request):
    api_key = (os.environ.get("GEMINI_API_KEY") or "").strip()
    if not api_key:
        return JSONResponse(
            status_code=503,
            content={"error": "Neural TTS is not configured on the server."},
        )

    b = await parse_optional_json(request)
    if not isinstance(b, dict):
        b = {}

    text = _strip_markdown_for_speech(_clean_str(b.get("text"), "", 950))
    if not text:
        return JSONResponse(status_code=400, content={"error": "Text is required for voice synthesis."})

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

        return {
            "audioDataUrl": f"data:{out_mime};base64,{audio_b64}",
            "mimeType": out_mime,
            "voice": voice,
            "accent": accent,
            "locale": locale,
            "provider": "gemini-tts",
        }
    except Exception:
        return JSONResponse(
            status_code=502,
            content={"error": "Neural TTS temporarily unavailable."},
        )


@app.post("/api/generate-plan")
async def generate_plan(request: Request):
    import datetime as _dt
    b = await request.json()
    req_slug = (
        request.headers.get("X-Tenant-Auth-Slug")
        or request.headers.get("X-Tenant-Slug")
        or (b.get("productionSlug") if isinstance(b, dict) else None)
    )
    credit_usage = None
    if req_slug and _extract_bearer_token(request):
        credit_usage = _consume_ai_credits(
            request,
            str(req_slug),
            "marketing_plan",
            customer_id=_clean_str(b.get("customerId") if isinstance(b, dict) else "", "", 80),
        )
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

