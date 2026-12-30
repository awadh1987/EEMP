"""Multi-Tenant Parity, Onboarding, Runtime & Accounting Sync Test Suite.

Verifies across a dynamically provisioned synthetic tenant (plus flagship `eemp` and `auslob`):
  1. Eager onboarding & schema parity (16-account CoA, normalized `accounting_journal_lines` +
     `trg_acc_jl_balanced` trigger, Phase 1-3 AP/Bank/FX/periods/sequences/idempotency tables,
     `governance_audit_logs`, `workspace_webhooks`, E2E/Comms/Deliverables tables, and initial
     `ai_credit_balance` row without manual SQL).
  2. `POST /api/inspect-site` auth (401), cross-tenant isolation (403), 0-credit lock (402
     structured `AI_CREDITS_REQUIRED`), and SSRF blocking (400 on loopback/private/0.0.0.0/ftp).
  3. Billing, credits, GL sync & governance audit parity:
     - AI credit top-up submission idempotency + workspace audit log visibility + approval GL sync
       and replay protection (404).
     - `client_payments` idempotency, GL sync into the tenant's isolated DB (zero cross-tenant
       leakage into `eemp`/`auslob`), idempotent repeat `paid` PATCH, and 409 on paid downgrade.
     - `subscription_payments` double-approval guard (no double-crediting `payg_credits_balance`)
       and 409 on paid downgrade.
  4. RBAC / SoD & Maker-Checker parity on the dynamically provisioned synthetic tenant.
  5. Complete teardown leaving zero synthetic DBs, rows, GL entries, or ephemeral sessions.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal
import json
import os
import warnings
from pathlib import Path
import re
import secrets
import sys
import urllib.error
import urllib.parse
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

REQUIRED_PARITY_TABLES = {
    "accounting_accounts",
    "accounting_invoices",
    "accounting_expenses",
    "accounting_journal_entries",
    "accounting_journal_lines",
    "accounting_periods",
    "accounting_doc_sequences",
    "accounting_idempotency",
    "accounting_vendor_bills",
    "accounting_bank_statements",
    "accounting_fx_rates",
    "governance_audit_logs",
    "workspace_webhooks",
    "workspace_webhook_deliveries",
    "e2e_workflows",
    "chat_threads",
    "client_deliverables",
    "client_payments",
    "portal_users",
    "tenant_brand_settings",
}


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


def _inspect_tenant_db_schema(db_name: str) -> tuple[set[str], set[str], list[str]]:
    parsed = urllib.parse.urlparse(_resolve_db_url())
    t_url = parsed._replace(path="/" + db_name).geturl()
    with psycopg.connect(t_url, connect_timeout=5) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = 'eemp';"
            )
            tables = {str(r[0]) for r in cur.fetchall()}
            cur.execute(
                "SELECT DISTINCT trigger_name FROM information_schema.triggers "
                "WHERE trigger_schema = 'eemp' AND event_object_table = 'accounting_journal_lines';"
            )
            triggers = {str(r[0]) for r in cur.fetchall()}
            cur.execute("SELECT code FROM eemp.accounting_accounts ORDER BY code;")
            coa_codes = [str(r[0]) for r in cur.fetchall()]
    return tables, triggers, coa_codes


@pytest.fixture(scope="module")
def parity_env():
    """Provision a synthetic tenant + ephemeral super-admin session and guarantee full cleanup."""
    rand_hex = secrets.token_hex(4)
    synth_slug = f"qa-parity-{rand_hex}"
    synth_db = _resolve_tenant_db_name(synth_slug)
    synth_email = f"owner+{rand_hex}@qa-parity.example"
    raw_admin_tok = "eemp_a_" + secrets.token_urlsafe(32)
    raw_refresh_tok = "eemp_r_" + secrets.token_urlsafe(32)
    admin_sess_id = f"pytest_mtp_{rand_hex}"

    # Create ephemeral super-admin session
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

    # Register synthetic tenant through the public self-registration API
    st, reg_data = http_req(
        "POST",
        "/api/tenants/register",
        headers={"X-Requested-With": "XMLHttpRequest"},
        body={
            "slug": synth_slug,
            "nameEn": f"QA Parity Agency {rand_hex}",
            "nameAr": f"وكالة اختبار التطابق {rand_hex}",
            "email": synth_email,
            "fullName": "QA Parity Owner",
            "password": "QaParity#2026!Secure",
            "tier": "growth",
            "billingCycle": "monthly",
        },
    )
    assert st == 201, f"Synthetic tenant registration failed: {st} {reg_data}"
    assert reg_data["ok"] is True
    assert reg_data["dbIsolated"] is True
    synth_token = reg_data["token"]

    tracked_eemp_idem_keys: list[str] = []

    ctx = {
        "synth_slug": synth_slug,
        "synth_db": synth_db,
        "synth_email": synth_email,
        "synth_token": synth_token,
        "synth_headers": {
            "Authorization": f"Bearer {synth_token}",
            "X-Tenant-Slug": synth_slug,
            "X-Client-Email": synth_email,
            "X-Requested-With": "XMLHttpRequest",
        },
        "admin_token": raw_admin_tok,
        "admin_headers_eemp": {
            "Authorization": f"Bearer {raw_admin_tok}",
            "X-Tenant-Slug": "eemp",
            "X-Requested-With": "XMLHttpRequest",
        },
        "tracked_eemp_idem_keys": tracked_eemp_idem_keys,
    }

    try:
        yield ctx
    finally:
        # 1. Clean up synthetic GL sync rows posted into flagship `eemp` DB
        try:
            with eemp_api.connect_tenant_db("eemp") as econn:
                with econn.cursor() as cur:
                    cur.execute(
                        "DELETE FROM eemp.accounting_journal_entries WHERE tenant_slug = 'eemp' AND description LIKE %s;",
                        (f"%{synth_slug}%",),
                    )
                    if tracked_eemp_idem_keys:
                        cur.execute(
                            "DELETE FROM eemp.accounting_idempotency WHERE tenant_slug = 'eemp' AND idempotency_key = ANY(%s);",
                            (tracked_eemp_idem_keys,),
                        )
                    cur.execute(
                        "DELETE FROM eemp.governance_audit_logs WHERE details_json::text LIKE %s;",
                        (f"%{synth_slug}%",),
                    )
                econn.commit()
        except Exception:
            pass

        # 2. Clean up control-plane rows & ephemeral super-admin session in `eemp_db`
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
            warnings.warn(f"test_multi_tenant_parity row teardown failed for {synth_slug}: {_teardown_exc}")

        # 3. Drop synthetic isolated tenant database cleanly
        try:
            with psycopg.connect(_resolve_db_url(), connect_timeout=5, autocommit=True) as aconn:
                with aconn.cursor() as cur:
                    cur.execute(
                        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = %s AND pid <> pg_backend_pid();",
                        (synth_db,),
                    )
                    cur.execute(f'DROP DATABASE IF EXISTS "{synth_db}" WITH (FORCE);')
        except Exception as _drop_exc:
            warnings.warn(f"test_multi_tenant_parity failed to drop {synth_db}: {_drop_exc}")


def test_dynamic_tenant_provisioning_and_existing_parity(parity_env):
    """Any newly provisioned tenant — plus `eemp` and `auslob` — has full 16-account CoA, trigger, and Phase 1-3 schema parity."""
    synth_slug = parity_env["synth_slug"]
    synth_db = parity_env["synth_db"]

    for db_name in (synth_db, "eemp_tenant_eemp", "eemp_tenant_auslob"):
        tables, triggers, coa_codes = _inspect_tenant_db_schema(db_name)
        missing = REQUIRED_PARITY_TABLES - tables
        assert not missing, f"{db_name} missing required parity tables: {sorted(missing)}"
        assert "trg_acc_jl_balanced" in triggers, f"{db_name} missing trg_acc_jl_balanced trigger"
        assert len(coa_codes) == 16, f"{db_name} expected 16 CoA accounts, got {len(coa_codes)}: {coa_codes}"
        for required_code in ("1010", "1020", "1100", "2050", "2200", "4010", "4020", "4090", "5090"):
            assert required_code in coa_codes, f"{db_name} missing CoA code {required_code}"

    # Verify synthetic tenant immediately has initial ai_credit_balance row (0 credits, locked)
    with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
        with mconn.cursor() as cur:
            cur.execute(
                "SELECT credits_balance, reserved_credits, is_unlocked FROM eemp.ai_credit_balance WHERE agency_slug = %s;",
                (synth_slug,),
            )
            bal_row = cur.fetchone()
    assert bal_row is not None, "Newly registered tenant missing initial eemp.ai_credit_balance row"
    assert int(bal_row[0]) == 0
    assert int(bal_row[1]) == 0
    assert bool(bal_row[2]) is False


def test_inspect_site_parity_and_security(parity_env):
    """Verify POST /api/inspect-site enforces 401 unauth, 403 cross-tenant, 402 0-credit lock, and 400 SSRF blocks."""
    synth_slug = parity_env["synth_slug"]
    synth_hdrs = parity_env["synth_headers"]
    adm_tok = parity_env["admin_token"]
    adm_eemp = parity_env["admin_headers_eemp"]

    # 1. Unauthenticated -> 401
    st, _ = http_req(
        "POST",
        "/api/inspect-site",
        headers={"X-Requested-With": "XMLHttpRequest"},
        body={"tenantSlug": synth_slug, "url": "https://example.com"},
    )
    assert st == 401, f"Expected 401 for unauth inspect-site, got {st}"

    # 2. Cross-tenant: super-admin targeting synthetic tenant or auslob -> 403
    for target in (synth_slug, "auslob"):
        st, _ = http_req(
            "POST",
            "/api/inspect-site",
            headers={
                "Authorization": f"Bearer {adm_tok}",
                "X-Tenant-Slug": target,
                "X-Requested-With": "XMLHttpRequest",
            },
            body={"tenantSlug": target, "url": "https://example.com"},
        )
        assert st == 403, f"Expected 403 for super-admin cross-tenant inspect-site on {target}, got {st}"

    # 3. Cross-tenant: synthetic tenant token targeting eemp or auslob -> 403
    for target in ("eemp", "auslob"):
        st, _ = http_req(
            "POST",
            "/api/inspect-site",
            headers={**synth_hdrs, "X-Tenant-Slug": target},
            body={"tenantSlug": target, "url": "https://example.com"},
        )
        assert st == 403, f"Expected 403 for synthetic tenant cross-tenant inspect-site on {target}, got {st}"

    # 4. Synthetic tenant with 0 credits / locked -> 402 structured AI_CREDITS_REQUIRED
    st, data = http_req(
        "POST",
        "/api/inspect-site",
        headers=synth_hdrs,
        body={"tenantSlug": synth_slug, "url": "https://example.com"},
    )
    assert st == 402, f"Expected 402 for locked 0-credit tenant, got {st}: {data}"
    detail = data.get("detail") if isinstance(data, dict) else {}
    assert isinstance(detail, dict) and detail.get("code") == "AI_CREDITS_REQUIRED"
    assert detail.get("locked") is True
    assert detail.get("availableCredits") == 0

    # 5. SSRF blocks (using exempt eemp admin token) -> 400
    for bad_url in (
        "http://127.0.0.1/",
        "http://169.254.169.254/latest/meta-data/",
        "http://0.0.0.0/",
        "ftp://example.com/file.txt",
    ):
        st, _ = http_req(
            "POST",
            "/api/inspect-site",
            headers=adm_eemp,
            body={"tenantSlug": "eemp", "url": bad_url},
        )
        assert st == 400, f"Expected 400 SSRF/scheme block for {bad_url}, got {st}"


def test_billing_credits_gl_sync_and_audit_parity(parity_env):
    """Verify AI top-up, client_payments, and subscription_payments idempotency, GL sync, isolation, and audit visibility."""
    synth_slug = parity_env["synth_slug"]
    synth_hdrs = parity_env["synth_headers"]
    adm_eemp = parity_env["admin_headers_eemp"]

    # --- A. AI Credit Top-Up Submission + Idempotency + Workspace Audit Visibility + Approval GL Sync ---
    idem_sub = f"idem-aipay-{secrets.token_hex(6)}"
    st1, sub1 = http_req(
        "POST",
        f"/api/workspaces/{synth_slug}/ai-billing/submissions",
        headers={**synth_hdrs, "Idempotency-Key": idem_sub},
        body={
            "paymentMethod": "bank_transfer",
            "packId": "pack_200",
            "currency": "USD",
            "referenceCode": "QA-AIPAY-REF-01",
            "notes": "QA synthetic top-up proof",
        },
    )
    assert st1 == 201, f"AI billing submission failed: {st1} {sub1}"
    sub_id = sub1["submission"]["id"]
    sub_code = sub1["submission"]["submissionCode"]

    # Replay with same Idempotency-Key returns same submission code without creating a duplicate
    st1_rep, sub1_rep = http_req(
        "POST",
        f"/api/workspaces/{synth_slug}/ai-billing/submissions",
        headers={**synth_hdrs, "Idempotency-Key": idem_sub},
        body={
            "paymentMethod": "bank_transfer",
            "packId": "pack_200",
            "currency": "USD",
            "referenceCode": "QA-AIPAY-REF-01",
        },
    )
    assert st1_rep == 201
    assert sub1_rep["submission"]["submissionCode"] == sub_code

    # Verify governance audit log is visible in the synthetic tenant's own audit-logs endpoint
    st_aud, aud_data = http_req(
        "GET",
        f"/api/workspaces/{synth_slug}/audit-logs?limit=20",
        headers=synth_hdrs,
    )
    assert st_aud == 200, f"Audit logs fetch failed: {st_aud} {aud_data}"
    actions = [item.get("action") for item in (aud_data.get("logs") or [])]
    assert "ai_billing.payment_submitted" in actions, f"Missing ai_billing.payment_submitted in tenant audit logs: {actions}"

    # Super-admin approves submission -> unlocks balance + posts balanced GL entry in eemp
    parity_env["tracked_eemp_idem_keys"].append(f"gl_sync:ai_topup:{sub_id}")
    st_app, app_data = http_req(
        "PATCH",
        f"/api/platform/ai-billing/approvals/{sub_id}",
        headers=adm_eemp,
        body={"decision": "approved"},
    )
    assert st_app == 200, f"AI billing approval failed: {st_app} {app_data}"
    assert app_data["balance"]["isUnlocked"] is True
    assert app_data["balance"]["availableCredits"] >= 200
    assert app_data.get("glSync", {}).get("synced") is True

    # Second approval attempt must be rejected (404 already reviewed) -> no double-credit
    st_app2, _ = http_req(
        "PATCH",
        f"/api/platform/ai-billing/approvals/{sub_id}",
        headers=adm_eemp,
        body={"decision": "approved"},
    )
    assert st_app2 == 404, f"Expected 404 on duplicate AI billing approval, got {st_app2}"

    # --- B. client_payments Idempotency + Isolated Tenant GL Sync + Paid Downgrade 409 ---
    idem_cp = f"idem-cpay-{secrets.token_hex(6)}"
    st_cp1, cp1 = http_req(
        "POST",
        f"/api/tenants/{synth_slug}/client-payments",
        headers={**synth_hdrs, "Idempotency-Key": idem_cp},
        body={
            "customerId": "qa_client_01",
            "customerEmail": "client@qa-parity.example",
            "invoiceRef": "INV-QA-001",
            "amountUsd": 350.0,
            "currency": "USD",
            "paymentMethod": "bank_iban",
            "referenceCode": "CP-REF-350",
            "notes": "QA synthetic client payment",
        },
    )
    assert st_cp1 == 201, f"Client payment create failed: {st_cp1} {cp1}"
    cp_id = cp1["payment"]["id"]

    # Replay with same Idempotency-Key returns same payment id
    st_cp1_rep, cp1_rep = http_req(
        "POST",
        f"/api/tenants/{synth_slug}/client-payments",
        headers={**synth_hdrs, "Idempotency-Key": idem_cp},
        body={
            "customerId": "qa_client_01",
            "customerEmail": "client@qa-parity.example",
            "invoiceRef": "INV-QA-001",
            "amountUsd": 350.0,
            "currency": "USD",
            "paymentMethod": "bank_iban",
            "referenceCode": "CP-REF-350",
        },
    )
    assert st_cp1_rep == 201
    assert cp1_rep["payment"]["id"] == cp_id

    # Snapshot eemp trial balance total before approving synthetic tenant client payment
    st_tb_eemp_before, tb_eemp_before = http_req(
        "GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=adm_eemp
    )
    assert st_tb_eemp_before == 200

    # Approve synthetic client payment -> GL sync in synthetic tenant's isolated DB
    st_cp_paid, cp_paid = http_req(
        "PATCH",
        f"/api/tenants/{synth_slug}/client-payments/{cp_id}",
        headers=synth_hdrs,
        body={"status": "paid"},
    )
    assert st_cp_paid == 200, f"Client payment approval failed: {st_cp_paid} {cp_paid}"
    assert cp_paid.get("glSync", {}).get("synced") is True

    # Verify synthetic tenant Trial Balance shows balanced 350.00 Dr / 350.00 Cr
    st_tb_s, tb_s = http_req(
        "GET",
        f"/api/commerce/reports/trial-balance?tenantSlug={synth_slug}",
        headers=synth_hdrs,
    )
    assert st_tb_s == 200, f"Synthetic trial balance failed: {st_tb_s} {tb_s}"
    assert tb_s["isBalanced"] is True
    assert Decimal(str(tb_s["grandDebits"])) == Decimal("350.00")
    assert Decimal(str(tb_s["grandCredits"])) == Decimal("350.00")

    # Verify zero leakage into eemp Trial Balance
    st_tb_eemp_after, tb_eemp_after = http_req(
        "GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=adm_eemp
    )
    assert st_tb_eemp_after == 200
    assert Decimal(str(tb_eemp_after["grandDebits"])) == Decimal(str(tb_eemp_before["grandDebits"]))

    # Second PATCH status=paid is idempotent
    st_cp_paid2, cp_paid2 = http_req(
        "PATCH",
        f"/api/tenants/{synth_slug}/client-payments/{cp_id}",
        headers=synth_hdrs,
        body={"status": "paid"},
    )
    assert st_cp_paid2 == 200
    assert cp_paid2.get("idempotent") is True

    # Downgrade paid client payment -> 409
    st_cp_down, _ = http_req(
        "PATCH",
        f"/api/tenants/{synth_slug}/client-payments/{cp_id}",
        headers=synth_hdrs,
        body={"status": "failed"},
    )
    assert st_cp_down == 409, f"Expected 409 on downgrading paid client payment, got {st_cp_down}"

    # --- C. subscription_payments Double-Approval Guard ---
    idem_top = f"idem-topup-{secrets.token_hex(6)}"
    st_top, top_data = http_req(
        "POST",
        f"/api/tenants/{synth_slug}/billing/topup",
        headers={**synth_hdrs, "Idempotency-Key": idem_top},
        body={
            "packId": "pack_200",
            "paymentMethod": "bank_iban",
            "currency": "USD",
            "referenceCode": "TOPUP-QA-200",
        },
    )
    assert st_top == 201, f"Billing topup failed: {st_top} {top_data}"
    sub_pay_id = top_data["payment"]["id"]
    parity_env["tracked_eemp_idem_keys"].append(f"gl_sync:sub_payment:{sub_pay_id}")

    # First approval -> paid
    st_v1, v1 = http_req(
        "PATCH",
        f"/api/platform/billing/payments/{sub_pay_id}",
        headers=adm_eemp,
        body={"status": "paid"},
    )
    assert st_v1 == 200, f"First subscription payment verify failed: {st_v1} {v1}"

    with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
        with mconn.cursor() as cur:
            cur.execute("SELECT payg_credits_balance FROM eemp.tenants WHERE slug = %s;", (synth_slug,))
            payg_after_first = int(cur.fetchone()[0] or 0)
    assert payg_after_first == 200, f"Expected payg_credits_balance=200 after first approval, got {payg_after_first}"

    # Second approval -> idempotent, MUST NOT double-credit
    st_v2, v2 = http_req(
        "PATCH",
        f"/api/platform/billing/payments/{sub_pay_id}",
        headers=adm_eemp,
        body={"status": "paid"},
    )
    assert st_v2 == 200
    assert v2.get("idempotent") is True

    with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
        with mconn.cursor() as cur:
            cur.execute("SELECT payg_credits_balance FROM eemp.tenants WHERE slug = %s;", (synth_slug,))
            payg_after_second = int(cur.fetchone()[0] or 0)
    assert payg_after_second == 200, f"Double-credit bug! payg_credits_balance became {payg_after_second}"

    # Downgrade paid subscription payment -> 409
    st_v_down, _ = http_req(
        "PATCH",
        f"/api/platform/billing/payments/{sub_pay_id}",
        headers=adm_eemp,
        body={"status": "failed"},
    )
    assert st_v_down == 409, f"Expected 409 on downgrading paid subscription payment, got {st_v_down}"


def test_maker_checker_sod_on_synthetic_tenant(parity_env):
    """Verify Maker-Checker & SoD rules work identically on any newly provisioned tenant."""
    synth_slug = parity_env["synth_slug"]
    maker_hdrs = parity_env["synth_headers"]
    checker_email = f"checker+{secrets.token_hex(3)}@qa-parity.example"

    # Create a second elevated user (checker) in the synthetic tenant
    st_u, u_data = http_req(
        "POST",
        f"/api/tenants/{synth_slug}/users",
        headers=maker_hdrs,
        body={
            "email": checker_email,
            "fullName": "QA Finance Controller",
            "password": "QaChecker#2026!Secure",
            "role": "tenant_admin",
        },
    )
    assert st_u == 201, f"Failed to create second tenant_admin: {st_u} {u_data}"
    checker_uid = u_data["user"]["id"]

    with eemp_api.connect_tenant_db(synth_slug) as tconn:
        checker_tok = eemp_api._create_portal_session(tconn, checker_uid, synth_slug)
        tconn.commit()

    checker_hdrs = {
        "Authorization": f"Bearer {checker_tok}",
        "X-Tenant-Slug": synth_slug,
        "X-Client-Email": checker_email,
        "X-Requested-With": "XMLHttpRequest",
    }

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    st_je, je_data = http_req(
        "POST",
        "/api/commerce/journal-entries",
        headers={**maker_hdrs, "Idempotency-Key": f"idem-mc-{secrets.token_hex(6)}"},
        body={
            "tenantSlug": synth_slug,
            "date": today,
            "description": "QA Maker-Checker Journal Entry",
            "requireApproval": True,
            "lines": [
                {"accountCode": "1010", "debitUsd": 125.0, "creditUsd": 0},
                {"accountCode": "4010", "debitUsd": 0, "creditUsd": 125.0},
            ],
        },
    )
    assert st_je == 201, f"Failed to create pending JE: {st_je} {je_data}"
    je_id = je_data["entry"]["id"]

    # Maker self-approval MUST fail with 403 SoD violation
    st_self, _ = http_req(
        "POST",
        f"/api/commerce/journal-entries/{je_id}/approve",
        headers=maker_hdrs,
        body={"tenantSlug": synth_slug},
    )
    assert st_self == 403, f"Expected 403 Maker-Checker self-approval block, got {st_self}"

    # Independent checker approves -> 200 and normalized lines inserted
    st_ok, ok_data = http_req(
        "POST",
        f"/api/commerce/journal-entries/{je_id}/approve",
        headers=checker_hdrs,
        body={"tenantSlug": synth_slug},
    )
    assert st_ok == 200, f"Independent checker approval failed: {st_ok} {ok_data}"

    with eemp_api.connect_tenant_db(synth_slug) as tconn:
        with tconn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*), SUM(debit_usd), SUM(credit_usd) FROM eemp.accounting_journal_lines WHERE journal_entry_id = %s;",
                (je_id,),
            )
            cnt, dr, cr = cur.fetchone()
    assert int(cnt) == 2
    assert Decimal(str(dr)) == Decimal("125.00")
    assert Decimal(str(cr)) == Decimal("125.00")
