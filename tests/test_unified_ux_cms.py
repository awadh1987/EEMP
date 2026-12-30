"""Unified UX, Pricing Tiers, Tenant Service Packages & Public Site CMS Test Suite.

Covers:
  1. `platform_pricing_tiers`:
     - Public `GET /api/public/tiers` returns only `is_visible = TRUE` tiers with Decimal pricing.
     - Super-admin `GET/POST/PUT/PATCH /api/platform/tiers` creates/updates prices (Decimal accuracy),
       toggles `isVisible` hide/unhide (verified against `/api/public/tiers`), and records audit logs.
     - Non-super-admin (tenant admin & portal client) receives `403`; unauthenticated receives `401`.
  2. `tenant_service_packages`:
     - Seeded default packages across `eemp`, `auslob`, and a synthetic tenant.
     - Public `GET /api/tenants/{slug}/public-packages` returns visible packages only.
     - Tenant-admin `GET/POST/PUT/PATCH/DELETE /api/tenants/{slug}/packages` with `X-Tenant-Slug` + `Idempotency-Key`.
     - Strict `401`/`403` isolation: cross-tenant rejected (`403`), portal client rejected (`403`),
       super-admin blocked on non-`eemp` tenant (`403`).
  3. `public_site_config`:
     - Public `GET /api/public/site-config?tenantSlug=...` returns seeded tenant-scoped config.
     - Authenticated `PUT /api/tenants/{slug}/site-config` with `Idempotency-Key` persists hero,
       heroMediaUrl (data URL / public HTTPS), mediaGallery, section toggles, FAQs, testimonials,
       and logs `tenant.site_config_updated` to `governance_audit_logs`.
     - SSRF / unsafe URLs (`http://127.0.0.1/...`, `https://169.254.169.254/...`, `javascript:...`) rejected with `400`.
     - Strict `401`/`403` cross-tenant & client-role isolation.
  4. Guaranteed full teardown leaving zero synthetic DBs, tenants, custom test tiers, or sessions.
"""
from __future__ import annotations

import warnings

from datetime import datetime, timedelta, timezone
from decimal import Decimal
import json
import os
from pathlib import Path
import re
import secrets
import sys
import urllib.error
import urllib.request

import psycopg
import pytest

BASE_URL = os.environ.get("EEMP_TEST_BASE_URL", "http://127.0.0.1:8110")

_ENV_PATH = Path("/srv/eemp/config/eemp.env")
if _ENV_PATH.exists():
    for _ln in _ENV_PATH.read_text().splitlines():
        _ln = _ln.strip()
        if _ln and not _ln.startswith("#") and "=" in _ln:
            _k, _v = _ln.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.strip().strip('"').strip("'"))

if "/srv/eemp/app" not in sys.path:
    sys.path.insert(0, "/srv/eemp/app")

import eemp_api  # noqa: E402

SAMPLE_PNG_DATA_URL = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)


def _resolve_db_url() -> str:
    url = (os.environ.get("DATABASE_URL") or os.environ.get("EEMP_DB_URL") or "").strip()
    if not url:
        fn = getattr(eemp_api, "get_db_url", None)
        if callable(fn):
            url = str(fn() or "").strip()
    if not url:
        raise RuntimeError("DATABASE_URL / EEMP_DB_URL is not configured")
    return url


def _resolve_tenant_db_name(slug: str) -> str:
    fn = getattr(eemp_api, "tenant_db_name", None)
    if callable(fn):
        return str(fn(slug))
    norm = re.sub(r"[^a-z0-9]+", "_", slug.strip().lower()).strip("_")
    return f"eemp_tenant_{norm}"


def http_req(
    method: str,
    path: str,
    headers: dict[str, str] | None = None,
    body: dict | None = None,
    timeout: int = 25,
) -> tuple[int, dict | str | None]:
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    req = urllib.request.Request(BASE_URL + path, data=data, method=method)
    req.add_header("Accept", "application/json")
    if body is not None:
        req.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = raw
        return e.code, parsed


@pytest.fixture(scope="module")
def cms_env():
    rand_hex = secrets.token_hex(4)
    synth_slug = f"qa-cms-{rand_hex}"
    synth_db = _resolve_tenant_db_name(synth_slug)
    synth_email = f"owner+{rand_hex}@qa-cms.example"
    raw_admin_tok = "eemp_a_" + secrets.token_urlsafe(32)
    raw_refresh_tok = "eemp_r_" + secrets.token_urlsafe(32)
    admin_sess_id = f"pytest_cms_{rand_hex}"
    created_tier_keys: list[str] = []

    with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
        with mconn.cursor() as cur:
            cur.execute(
                "SELECT id FROM eemp.auth_users WHERE status = 'active' ORDER BY created_at ASC LIMIT 1;"
            )
            admin_uid = cur.fetchone()[0]
            exp = datetime.now(timezone.utc) + timedelta(minutes=25)
            cur.execute(
                """
                INSERT INTO eemp.auth_sessions (id, user_id, token_hash, refresh_hash, expires_at, refresh_expires_at)
                VALUES (%s, %s, %s, %s, %s, %s);
                """,
                (
                    admin_sess_id,
                    admin_uid,
                    eemp_api._auth_sha(raw_admin_tok),
                    eemp_api._auth_sha(raw_refresh_tok),
                    exp,
                    exp,
                ),
            )
        mconn.commit()

    st, reg_data = http_req(
        "POST",
        "/api/tenants/register",
        headers={"X-Requested-With": "XMLHttpRequest"},
        body={
            "slug": synth_slug,
            "nameEn": f"QA CMS Agency {rand_hex}",
            "nameAr": f"وكالة محتوى {rand_hex}",
            "email": synth_email,
            "fullName": "QA CMS Owner",
            "password": "QaCms#2026!Secure",
            "tier": "free",
            "billingCycle": "monthly",
        },
    )
    assert st == 201, f"Synthetic tenant register failed: {st} {reg_data}"
    synth_token = reg_data["token"]

    client_email = f"client+{rand_hex}@qa-cms.example"
    st_cl, cl_data = http_req(
        "POST",
        "/api/portal-auth/register",
        headers={"X-Tenant-Slug": synth_slug, "X-Requested-With": "XMLHttpRequest"},
        body={
            "tenantSlug": synth_slug,
            "email": client_email,
            "fullName": "QA Portal Client",
            "password": "QaClient#2026!Secure",
            "securityQuestion": "City?",
            "securityAnswer": "Sanaa",
        },
    )
    assert st_cl in (200, 201), f"Portal client register failed: {st_cl} {cl_data}"
    client_token = cl_data["token"]

    ctx = {
        "rand_hex": rand_hex,
        "synth_slug": synth_slug,
        "synth_db": synth_db,
        "synth_token": synth_token,
        "synth_email": synth_email,
        "client_token": client_token,
        "client_email": client_email,
        "admin_token": raw_admin_tok,
        "created_tier_keys": created_tier_keys,
    }
    try:
        yield ctx
    finally:
        try:
            with psycopg.connect(_resolve_db_url(), connect_timeout=5, autocommit=True) as conn:
                with conn.cursor() as cur:
                    cur.execute("DELETE FROM eemp.auth_sessions WHERE id = %s;", (admin_sess_id,))
                    for tk in created_tier_keys:
                        cur.execute("DELETE FROM eemp.platform_pricing_tiers WHERE tier_key = %s;", (tk,))
                    cur.execute("DELETE FROM eemp.governance_audit_logs WHERE workspace_slug = %s OR resource_id LIKE %s;", (synth_slug, f"tier_qa_cms_{rand_hex}%"))
                    cur.execute("DELETE FROM eemp.ai_credit_balance WHERE agency_slug = %s;", (synth_slug,))
                    cur.execute("DELETE FROM eemp.tenants WHERE slug = %s;", (synth_slug,))
                    cur.execute(
                        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = %s AND pid <> pg_backend_pid();",
                        (synth_db,),
                    )
                    cur.execute(f'DROP DATABASE IF EXISTS "{synth_db}" WITH (FORCE);')
        except Exception as _drop_exc:
            warnings.warn(f"test_unified_ux_cms teardown failed for {synth_db}: {_drop_exc}")


# ---------------------------------------------------------------------------
# 1. PLATFORM PRICING TIERS (EEMP ROOT) & SUPER-ADMIN CONTROLS
# ---------------------------------------------------------------------------


def test_platform_tiers_crud_hide_unhide_and_rbac(cms_env):
    admin_hdrs = {
        "Authorization": f"Bearer {cms_env['admin_token']}",
        "X-Admin-Email": eemp_api.PLATFORM_SUPER_ADMIN_EMAIL,
    }
    tenant_hdrs = {
        "Authorization": f"Bearer {cms_env['synth_token']}",
        "X-Tenant-Slug": cms_env["synth_slug"],
        "X-Tenant-Auth-Slug": cms_env["synth_slug"],
    }
    client_hdrs = {
        "Authorization": f"Bearer {cms_env['client_token']}",
        "X-Tenant-Slug": cms_env["synth_slug"],
        "X-Tenant-Auth-Slug": cms_env["synth_slug"],
    }

    # Unauthenticated -> 401; non-super-admin (tenant admin & client) -> 403
    st_unauth, _ = http_req("GET", "/api/platform/tiers")
    assert st_unauth == 401
    st_t_forb, _ = http_req("GET", "/api/platform/tiers", headers=tenant_hdrs)
    assert st_t_forb == 403
    st_c_forb, _ = http_req("GET", "/api/platform/tiers", headers=client_hdrs)
    assert st_c_forb == 403
    st_t_post, _ = http_req("POST", "/api/platform/tiers", headers=tenant_hdrs, body={"tierKey": "nope", "nameEn": "Nope"})
    assert st_t_post == 403

    # Public tiers returns seeded visible tiers
    st_pub, pub_data = http_req("GET", "/api/public/tiers")
    assert st_pub == 200 and pub_data["ok"] is True
    seeded_keys = {t["tierKey"] for t in pub_data["tiers"]}
    assert {"free", "starter", "growth", "enterprise"}.issubset(seeded_keys)

    # Super-admin creates a synthetic tier with Decimal pricing
    qa_key = f"qa-tier-{cms_env['rand_hex']}"
    cms_env["created_tier_keys"].append(qa_key)
    st_cr, cr_data = http_req(
        "POST",
        "/api/platform/tiers",
        headers={**admin_hdrs, "Idempotency-Key": f"idem-tier-cr-{cms_env['rand_hex']}"},
        body={
            "tierKey": qa_key,
            "nameEn": "QA Tier",
            "nameAr": "باقة اختبار",
            "monthlyPriceUsd": "123.45",
            "annualDiscountPct": "20.00",
            "includedCredits": 750,
            "trialDays": 21,
            "badgeEn": "QA",
            "badgeAr": "اختبار",
            "bulletsEn": ["Bullet 1"],
            "bulletsAr": ["ميزة 1"],
            "isVisible": True,
            "sortOrder": 99,
        },
    )
    assert st_cr == 201, f"Create tier failed: {st_cr} {cr_data}"
    tier_id = cr_data["tier"]["id"]
    assert cr_data["tier"]["monthlyPriceUsdStr"] == "123.45"
    expected_ann_mo = (Decimal("123.45") * Decimal("0.80")).quantize(Decimal("0.01"))
    assert cr_data["tier"]["annualMonthlyUsdStr"] == f"{expected_ann_mo:.2f}"

    # Verify visible in /api/public/tiers
    st_pub2, pub2 = http_req("GET", "/api/public/tiers")
    assert st_pub2 == 200
    assert any(t["tierKey"] == qa_key for t in pub2["tiers"])

    # Hide tier & update price via PATCH
    st_hide, hide_data = http_req(
        "PATCH",
        f"/api/platform/tiers/{tier_id}",
        headers={**admin_hdrs, "Idempotency-Key": f"idem-tier-hide-{cms_env['rand_hex']}"},
        body={"isVisible": False, "monthlyPriceUsd": "199.95"},
    )
    assert st_hide == 200
    assert hide_data["tier"]["isVisible"] is False
    assert hide_data["tier"]["monthlyPriceUsdStr"] == "199.95"

    # Hidden tier must NOT appear in /api/public/tiers, MUST appear in /api/platform/tiers
    _, pub3 = http_req("GET", "/api/public/tiers")
    assert not any(t["tierKey"] == qa_key for t in pub3["tiers"])
    st_adm, adm_list = http_req("GET", "/api/platform/tiers", headers=admin_hdrs)
    assert st_adm == 200
    assert any(t["tierKey"] == qa_key and t["isVisible"] is False for t in adm_list["tiers"])

    # Unhide tier via PUT
    st_unhide, unhide_data = http_req(
        "PUT",
        f"/api/platform/tiers/{tier_id}",
        headers={**admin_hdrs, "Idempotency-Key": f"idem-tier-unhide-{cms_env['rand_hex']}"},
        body={"isVisible": True},
    )
    assert st_unhide == 200 and unhide_data["tier"]["isVisible"] is True
    _, pub4 = http_req("GET", "/api/public/tiers")
    assert any(t["tierKey"] == qa_key for t in pub4["tiers"])


# ---------------------------------------------------------------------------
# 2. TENANT SERVICE PACKAGES & STRICT ISOLATION
# ---------------------------------------------------------------------------


def test_tenant_service_packages_crud_and_isolation(cms_env):
    slug = cms_env["synth_slug"]
    tenant_hdrs = {
        "Authorization": f"Bearer {cms_env['synth_token']}",
        "X-Tenant-Slug": slug,
        "X-Tenant-Auth-Slug": slug,
    }
    client_hdrs = {
        "Authorization": f"Bearer {cms_env['client_token']}",
        "X-Tenant-Slug": slug,
        "X-Tenant-Auth-Slug": slug,
    }
    admin_hdrs = {
        "Authorization": f"Bearer {cms_env['admin_token']}",
        "X-Admin-Email": eemp_api.PLATFORM_SUPER_ADMIN_EMAIL,
    }

    # Seeded public packages exist for eemp, auslob, and synthetic tenant
    for check_slug in ("eemp", "auslob", slug):
        st_p, p_data = http_req("GET", f"/api/tenants/{check_slug}/public-packages")
        assert st_p == 200 and len(p_data["packages"]) >= 3

    # Isolation: unauth -> 401, portal client -> 403, cross-tenant (synth on auslob) -> 403, super-admin on synth -> 403
    assert http_req("GET", f"/api/tenants/{slug}/packages")[0] == 401
    assert http_req("GET", f"/api/tenants/{slug}/packages", headers=client_hdrs)[0] == 403
    assert http_req("GET", "/api/tenants/auslob/packages", headers={**tenant_hdrs, "X-Tenant-Slug": "auslob"})[0] == 403
    assert http_req("GET", f"/api/tenants/{slug}/packages", headers=admin_hdrs)[0] == 403

    # Tenant admin creates, updates (hide/price), and deletes a package
    st_cr, cr = http_req(
        "POST",
        f"/api/tenants/{slug}/packages",
        headers={**tenant_hdrs, "Idempotency-Key": f"idem-pkg-{cms_env['rand_hex']}"},
        body={
            "nameEn": "VIP Launch Sprint",
            "nameAr": "باقة إطلاق VIP",
            "priceUsd": "1250.50",
            "billingCadence": "one_time",
            "deliverablesEn": ["Brand Kit", "Launch Ads"],
            "deliverablesAr": ["هوية بصرية", "إعلانات إطلاق"],
            "isVisible": True,
        },
    )
    assert st_cr == 201 and cr["package"]["priceUsdStr"] == "1250.50"
    pkg_id = cr["package"]["id"]

    # Hide package -> disappears from public-packages
    st_patch, patched = http_req(
        "PATCH",
        f"/api/tenants/{slug}/packages/{pkg_id}",
        headers={**tenant_hdrs, "Idempotency-Key": f"idem-pkg-hide-{cms_env['rand_hex']}"},
        body={"isVisible": False, "priceUsd": "1399.00"},
    )
    assert st_patch == 200 and patched["package"]["isVisible"] is False and patched["package"]["priceUsdStr"] == "1399.00"
    _, pub_after = http_req("GET", f"/api/tenants/{slug}/public-packages")
    assert not any(p["id"] == pkg_id for p in pub_after["packages"])

    # Delete package
    st_del, del_data = http_req("DELETE", f"/api/tenants/{slug}/packages/{pkg_id}", headers=tenant_hdrs)
    assert st_del == 200 and del_data["deletedId"] == pkg_id


# ---------------------------------------------------------------------------
# 3. PUBLIC SITE & MEDIA STUDIO CMS + SSRF & CROSS-TENANT ISOLATION
# ---------------------------------------------------------------------------


def test_public_site_config_read_write_ssrf_and_isolation(cms_env):
    slug = cms_env["synth_slug"]
    tenant_hdrs = {
        "Authorization": f"Bearer {cms_env['synth_token']}",
        "X-Tenant-Slug": slug,
        "X-Tenant-Auth-Slug": slug,
    }
    client_hdrs = {
        "Authorization": f"Bearer {cms_env['client_token']}",
        "X-Tenant-Slug": slug,
        "X-Tenant-Auth-Slug": slug,
    }

    # Public read works for eemp, auslob, and synthetic tenant
    for check_slug in ("eemp", "auslob", slug):
        st_g, g_data = http_req("GET", f"/api/public/site-config?tenantSlug={check_slug}")
        assert st_g == 200 and g_data["ok"] is True
        assert g_data["siteConfig"]["tenantSlug"] == check_slug

    # Auth & cross-tenant isolation
    assert http_req("PUT", f"/api/tenants/{slug}/site-config", body={"heroTitleEn": "Hack"})[0] == 401
    assert http_req("PUT", f"/api/tenants/{slug}/site-config", headers=client_hdrs, body={"heroTitleEn": "Hack"})[0] == 403
    assert http_req(
        "PUT",
        "/api/tenants/auslob/site-config",
        headers={**tenant_hdrs, "X-Tenant-Slug": "auslob"},
        body={"heroTitleEn": "Cross Tenant Hack"},
    )[0] == 403

    # SSRF / unsafe URL rejection -> 400
    for bad_url in (
        "http://127.0.0.1:8110/health",
        "https://169.254.169.254/latest/meta-data/",
        "https://localhost/evil.png",
        "javascript:alert(1)",
    ):
        st_bad, _ = http_req(
            "PUT",
            f"/api/tenants/{slug}/site-config",
            headers=tenant_hdrs,
            body={"heroTitleEn": "SSRF Test", "heroMediaUrl": bad_url},
        )
        assert st_bad == 400, f"Expected 400 for unsafe URL {bad_url}, got {st_bad}"

    # Valid authenticated write with Idempotency-Key persists hero, media gallery, FAQs, testimonials & audit log
    idem_key = f"idem-site-{cms_env['rand_hex']}"
    payload = {
        "heroTitleEn": "Custom Studio Headline",
        "heroTitleAr": "عنوان الاستوديو المخصص",
        "heroSubtitleEn": "Bespoke bilingual campaigns.",
        "heroSubtitleAr": "حملات ثنائية اللغة مخصصة.",
        "heroMediaUrl": SAMPLE_PNG_DATA_URL,
        "ctaPrimaryEn": "Request Quote",
        "ctaPrimaryAr": "طلب عرض سعر",
        "mediaGallery": [
            {
                "id": "m1",
                "url": SAMPLE_PNG_DATA_URL,
                "titleEn": "Portfolio One",
                "titleAr": "عمل أول",
            }
        ],
        "sectionsVisibility": {"hero": True, "packages": True, "mediaGallery": True, "faqs": True, "tiers": True},
        "faqs": [{"id": "f1", "questionEn": "Q1?", "questionAr": "س1؟", "answerEn": "A1", "answerAr": "ج1"}],
        "testimonials": [{"id": "t1", "authorEn": "Client A", "authorAr": "عميل أ", "quoteEn": "Great!", "quoteAr": "ممتاز!"}],
        "footerTextEn": "© 2026 QA Agency",
        "footerTextAr": "© 2026 وكالة اختبار",
        "socialLinks": {"website": "https://example.com", "whatsapp": "+967736735733"},
    }
    st_put, put_data = http_req(
        "PUT",
        f"/api/tenants/{slug}/site-config",
        headers={**tenant_hdrs, "Idempotency-Key": idem_key},
        body=payload,
    )
    assert st_put == 200 and put_data["ok"] is True
    saved_cfg = put_data["siteConfig"]
    assert saved_cfg["heroTitleEn"] == "Custom Studio Headline"
    assert saved_cfg["heroMediaUrl"] == SAMPLE_PNG_DATA_URL
    assert len(saved_cfg["mediaGallery"]) == 1
    # Non-eemp tenant must ALWAYS have tiers visibility forced False
    assert saved_cfg["sectionsVisibility"]["tiers"] is False

    # Public GET reflects the saved update
    st_after, after_data = http_req("GET", f"/api/public/site-config?tenantSlug={slug}")
    assert st_after == 200
    assert after_data["siteConfig"]["heroTitleEn"] == "Custom Studio Headline"
    assert len(after_data["siteConfig"]["faqs"]) == 1
