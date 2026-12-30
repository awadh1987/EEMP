"""Tenant Brand, Custom Logo & Profile Control Panel Test Suite.

Verifies across flagship `eemp`, `auslob`, and a dynamically provisioned synthetic tenant:
  1. Seeded `tenant_brand_settings` parity across `eemp`, `auslob`, and newly registered tenants.
  2. Authenticated `PUT /api/tenants/{slug}/brand` with `X-Tenant-Slug` + `Idempotency-Key`:
     - Persists display names (EN/AR), custom base64 PNG logo, public HTTPS logo URL, brand colors,
       and contact profile metadata (`email`, `whatsapp`).
     - Supports idempotent replay and explicit `clearLogo: true`.
     - Records `tenant.brand_updated` in the tenant's `governance_audit_logs`.
  3. Strict `401`/`403` isolation: unauthenticated rejected (`401`), cross-tenant rejected (`403`),
     Super Admin blocked from non-`eemp` tenant brand mutation (`403`), and portal `client` role
     blocked (`403`).
  4. Full teardown leaving zero synthetic DBs, tenants, rows, or ephemeral sessions.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
import secrets
import sys
import warnings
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
        url = str(getattr(eemp_api, "DATABASE_URL", "") or "").strip()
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
def brand_env():
    """Provision a synthetic tenant + ephemeral super-admin session and guarantee clean teardown."""
    rand_hex = secrets.token_hex(4)
    synth_slug = f"qa-brand-{rand_hex}"
    synth_db = _resolve_tenant_db_name(synth_slug)
    synth_email = f"owner+{rand_hex}@qa-brand.example"
    raw_admin_tok = "eemp_a_" + secrets.token_urlsafe(32)
    raw_refresh_tok = "eemp_r_" + secrets.token_urlsafe(32)
    admin_sess_id = f"pytest_brand_{rand_hex}"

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
            "nameEn": f"QA Brand Agency {rand_hex}",
            "nameAr": f"وكالة هوية {rand_hex}",
            "email": synth_email,
            "fullName": "QA Brand Owner",
            "password": "QaBrand#2026!Secure",
            "tier": "free",
            "billingCycle": "monthly",
        },
    )
    assert st == 201, f"Synthetic tenant register failed: {st} {reg_data}"
    synth_token = reg_data["token"]

    # Create a portal client user inside the synthetic tenant to test 403 client isolation
    client_email = f"client+{rand_hex}@qa-brand.example"
    st_cl, cl_data = http_req(
        "POST",
        "/api/portal-auth/register",
        headers={"X-Tenant-Slug": synth_slug, "X-Requested-With": "XMLHttpRequest"},
        body={
            "tenantSlug": synth_slug,
            "email": client_email,
            "fullName": "QA Portal Client",
            "companyName": "Client Corp",
            "password": "QaClient#2026!Secure",
        },
    )
    assert st_cl == 201, f"Portal client register failed: {st_cl} {cl_data}"
    client_token = cl_data["token"]

    ctx = {
        "synth_slug": synth_slug,
        "synth_db": synth_db,
        "synth_headers": {
            "Authorization": f"Bearer {synth_token}",
            "X-Tenant-Slug": synth_slug,
            "X-Client-Email": synth_email,
            "X-Requested-With": "XMLHttpRequest",
        },
        "client_headers": {
            "Authorization": f"Bearer {client_token}",
            "X-Tenant-Slug": synth_slug,
            "X-Client-Email": client_email,
            "X-Requested-With": "XMLHttpRequest",
        },
        "admin_token": raw_admin_tok,
    }

    try:
        yield ctx
    finally:
        try:
            with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
                with mconn.cursor() as cur:
                    cur.execute("DELETE FROM eemp.auth_sessions WHERE id = %s;", (admin_sess_id,))
                    cur.execute("DELETE FROM eemp.ai_usage_ledger WHERE agency_slug = %s;", (synth_slug,))
                    cur.execute("DELETE FROM eemp.ai_payment_submissions WHERE agency_slug = %s;", (synth_slug,))
                    cur.execute("DELETE FROM eemp.ai_credit_balance WHERE agency_slug = %s;", (synth_slug,))
                    cur.execute("DELETE FROM eemp.subscription_payments WHERE tenant_slug = %s;", (synth_slug,))
                    cur.execute("DELETE FROM eemp.ai_credit_ledger WHERE tenant_slug = %s;", (synth_slug,))
                    cur.execute(
                        "DELETE FROM eemp.governance_audit_logs WHERE workspace_slug = %s OR details_json::text LIKE %s;",
                        (synth_slug, f"%{synth_slug}%"),
                    )
                    cur.execute("DELETE FROM eemp.tenants WHERE slug = %s;", (synth_slug,))
                mconn.commit()
        except Exception as _teardown_exc:
            warnings.warn(f"test_tenant_brand_profile row teardown failed for {synth_slug}: {_teardown_exc}")

        try:
            with psycopg.connect(_resolve_db_url(), connect_timeout=5, autocommit=True) as aconn:
                with aconn.cursor() as cur:
                    cur.execute(
                        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = %s AND pid <> pg_backend_pid();",
                        (synth_db,),
                    )
                    cur.execute(f'DROP DATABASE IF EXISTS "{synth_db}" WITH (FORCE);')
        except Exception as _drop_exc:
            warnings.warn(f"test_tenant_brand_profile failed to drop {synth_db}: {_drop_exc}")


def test_tenant_brand_seeded_across_all_tenants(brand_env):
    """eemp, auslob, and any newly registered tenant expose seeded tenant_brand_settings via GET."""
    synth_slug = brand_env["synth_slug"]
    for slug in ("eemp", "auslob", synth_slug):
        st, data = http_req("GET", f"/api/tenants/{slug}/brand")
        assert st == 200, f"GET /api/tenants/{slug}/brand failed: {st} {data}"
        assert data.get("ok") is True
        brand = data.get("brand") or {}
        assert brand.get("tenantSlug") == slug
        assert brand.get("nameEn"), f"Empty nameEn for {slug}"
        assert brand.get("nameAr"), f"Empty nameAr for {slug}"
        assert brand.get("primaryColor"), f"Empty primaryColor for {slug}"
        assert brand.get("accentColor"), f"Empty accentColor for {slug}"


def test_tenant_brand_update_logo_idempotency_and_audit(brand_env):
    """Tenant admin updates name, base64 PNG logo, HTTPS logo URL, colors, metadata, idempotent replay, clearLogo & audit log."""
    synth_slug = brand_env["synth_slug"]
    hdrs = brand_env["synth_headers"]
    idem_key = f"idem-brand-{secrets.token_hex(6)}"

    # 1. Update brand with PNG data URL + custom colors + contact metadata
    st1, res1 = http_req(
        "PUT",
        f"/api/tenants/{synth_slug}/brand",
        headers={**hdrs, "Idempotency-Key": idem_key},
        body={
            "nameEn": "Nova Horizon Media",
            "nameAr": "نوفا هورايزن ميديا",
            "taglineEn": "Full-Funnel Creative Agency",
            "taglineAr": "وكالة تسويق وإبداع متكاملة",
            "logoDataUrl": SAMPLE_PNG_DATA_URL,
            "primaryColor": "#1d4ed8",
            "accentColor": "#eab308",
            "email": "hello@novahorizon.example",
            "whatsapp": "+967771234567",
        },
    )
    assert st1 == 200, f"PUT brand failed: {st1} {res1}"
    assert res1["brand"]["nameEn"] == "Nova Horizon Media"
    assert res1["brand"]["logoDataUrl"] == SAMPLE_PNG_DATA_URL
    assert res1["brand"]["primaryColor"] == "#1d4ed8"
    assert res1["brand"]["accentColor"] == "#eab308"
    assert res1["brand"]["email"] == "hello@novahorizon.example"

    # 2. Verify persistence on GET
    st_g1, g1 = http_req("GET", f"/api/tenants/{synth_slug}/brand")
    assert st_g1 == 200
    assert g1["brand"]["nameEn"] == "Nova Horizon Media"
    assert g1["brand"]["logoDataUrl"] == SAMPLE_PNG_DATA_URL
    assert g1["brand"]["whatsapp"] == "+967771234567"

    # 3. Replay with same Idempotency-Key returns cached response without overwriting
    st_rep, rep = http_req(
        "PUT",
        f"/api/tenants/{synth_slug}/brand",
        headers={**hdrs, "Idempotency-Key": idem_key},
        body={
            "nameEn": "Should Not Overwrite",
            "nameAr": "لا يجب الكتابة فوقها",
            "primaryColor": "#000000",
        },
    )
    assert st_rep == 200
    assert rep["brand"]["nameEn"] == "Nova Horizon Media"

    # 4. Update with public HTTPS logoUrl
    https_logo = "https://cdn.example.com/assets/nova-logo.png"
    st2, res2 = http_req(
        "PUT",
        f"/api/tenants/{synth_slug}/brand",
        headers={**hdrs, "Idempotency-Key": f"idem-brand-url-{secrets.token_hex(5)}"},
        body={
            "nameEn": "Nova Horizon Media",
            "nameAr": "نوفا هورايزن ميديا",
            "logoUrl": https_logo,
            "primaryColor": "#1d4ed8",
            "accentColor": "#eab308",
        },
    )
    assert st2 == 200
    assert res2["brand"]["logoDataUrl"] == https_logo

    # 5. Clear logo explicitly
    st3, res3 = http_req(
        "PUT",
        f"/api/tenants/{synth_slug}/brand",
        headers={**hdrs, "Idempotency-Key": f"idem-brand-clr-{secrets.token_hex(5)}"},
        body={
            "nameEn": "Nova Horizon Media",
            "nameAr": "نوفا هورايزن ميديا",
            "clearLogo": True,
            "primaryColor": "#1d4ed8",
            "accentColor": "#eab308",
        },
    )
    assert st3 == 200
    assert res3["brand"]["logoDataUrl"] == ""
    st_g3, g3 = http_req("GET", f"/api/tenants/{synth_slug}/brand")
    assert st_g3 == 200 and g3["brand"]["logoDataUrl"] == ""

    # 6. Verify governance_audit_logs recorded tenant.brand_updated
    st_aud, aud_data = http_req("GET", f"/api/workspaces/{synth_slug}/audit-logs?limit=20", headers=hdrs)
    assert st_aud == 200
    actions = [x.get("action") for x in (aud_data.get("logs") or [])]
    assert "tenant.brand_updated" in actions, f"Expected tenant.brand_updated in audit logs: {actions}"


def test_tenant_brand_strict_401_403_isolation(brand_env):
    """Strict 401 unauth, 403 cross-tenant, 403 super-admin on agency, and 403 portal client blocks."""
    synth_slug = brand_env["synth_slug"]
    hdrs = brand_env["synth_headers"]
    client_hdrs = brand_env["client_headers"]
    adm_tok = brand_env["admin_token"]

    # 1. Unauthenticated -> 401
    st_u, _ = http_req(
        "PUT",
        f"/api/tenants/{synth_slug}/brand",
        headers={"X-Tenant-Slug": synth_slug, "X-Requested-With": "XMLHttpRequest"},
        body={"nameEn": "Unauth Hack"},
    )
    assert st_u == 401, f"Expected 401 for unauth brand update, got {st_u}"

    # 2. Cross-tenant: synthetic tenant admin cannot edit auslob or eemp brand -> 403
    for target in ("auslob", "eemp"):
        st_xt, _ = http_req(
            "PUT",
            f"/api/tenants/{target}/brand",
            headers={**hdrs, "X-Tenant-Slug": target},
            body={"nameEn": "Cross Tenant Hack"},
        )
        assert st_xt == 403, f"Expected 403 for synthetic admin updating {target} brand, got {st_xt}"

    # 3. Super-admin cannot edit non-eemp tenant brand (auslob or synthetic) -> 403
    for target in (synth_slug, "auslob"):
        st_sa, _ = http_req(
            "PUT",
            f"/api/tenants/{target}/brand",
            headers={
                "Authorization": f"Bearer {adm_tok}",
                "X-Tenant-Slug": target,
                "X-Requested-With": "XMLHttpRequest",
            },
            body={"nameEn": "Super Admin Bypass"},
        )
        assert st_sa == 403, f"Expected 403 for super-admin updating {target} brand, got {st_sa}"

    # 4. Portal client inside synthetic tenant cannot edit tenant brand -> 403
    st_cl, _ = http_req(
        "PUT",
        f"/api/tenants/{synth_slug}/brand",
        headers=client_hdrs,
        body={"nameEn": "Client Role Escalation"},
    )
    assert st_cl == 403, f"Expected 403 for portal client updating tenant brand, got {st_cl}"
