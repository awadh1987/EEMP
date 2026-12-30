"""Tenant Billing Policy, Free 1-Client Starter Tier, Prepaid/Postpaid & Monthly Lock/Auto-Unlock Tests.

Verifies across a dynamically provisioned synthetic tenant (plus `eemp` and `auslob`):
  1. Per-tenant billing policy defaults (`billing_mode=prepaid`, `free_client_quota=1`,
     `billing_status=active`, `grace_days=7`, `monthly_cycle_anchor=1`) and backfill on existing tenants.
  2. Free 1-Client Marketing Allowance: 1st client creation + 1 free live-site audit on 0-credit
     prepaid tenant; 2nd audit -> 402 `AI_CREDITS_REQUIRED`; 2nd client -> 402 `FREE_CLIENT_QUOTA_EXCEEDED`.
  3. Postpaid mode, `Decimal` credit limit enforcement (`402 POSTPAID_CREDIT_LIMIT_EXCEEDED`),
     monthly overdue cycle evaluation -> `suspended`, blocking AI generation & automated publishing
     (`402 BILLING_SUSPENDED`) while keeping read-only reports & payment submissions unlocked (`200`/`201`).
  4. Idempotent settlement (`POST /api/platform/billing/settle` with `Idempotency-Key`) that
     auto-unlocks the tenant, syncs a balanced GL journal entry + transactional audit log, and
     re-enables AI execution cleanly.
  5. Strict `401`/`403` cross-tenant and super-admin RBAC isolation with guaranteed full teardown.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal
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
def bill_env():
    """Provision a synthetic tenant + ephemeral super-admin session and guarantee zero leftovers."""
    rand_hex = secrets.token_hex(4)
    synth_slug = f"qa-bill-{rand_hex}"
    synth_db = _resolve_tenant_db_name(synth_slug)
    synth_email = f"owner+{rand_hex}@qa-bill.example"
    raw_admin_tok = "eemp_a_" + secrets.token_urlsafe(32)
    raw_refresh_tok = "eemp_r_" + secrets.token_urlsafe(32)
    admin_sess_id = f"pytest_bill_{rand_hex}"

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
            "nameEn": f"QA Billing Agency {rand_hex}",
            "nameAr": f"وكالة اختبار الفوترة {rand_hex}",
            "email": synth_email,
            "fullName": "QA Billing Owner",
            "password": "QaBilling#2026!Secure",
            "tier": "free",
            "billingCycle": "monthly",
        },
    )
    assert st == 201, f"Synthetic tenant register failed: {st} {reg_data}"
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
        "admin_headers": {
            "Authorization": f"Bearer {raw_admin_tok}",
            "X-Tenant-Slug": "eemp",
            "X-Requested-With": "XMLHttpRequest",
        },
        "tracked_eemp_idem_keys": tracked_eemp_idem_keys,
    }

    try:
        yield ctx
    finally:
        # 1. Clean up any synthetic GL / idempotency / audit rows in eemp_tenant_eemp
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

        # 2. Clean up control-plane rows & ephemeral super-admin session in eemp_db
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
            warnings.warn(f"test_billing_policy row teardown failed for {synth_slug}: {_teardown_exc}")

        # 3. Drop synthetic tenant database cleanly
        try:
            with psycopg.connect(_resolve_db_url(), connect_timeout=5, autocommit=True) as aconn:
                with aconn.cursor() as cur:
                    cur.execute(
                        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = %s AND pid <> pg_backend_pid();",
                        (synth_db,),
                    )
                    cur.execute(f'DROP DATABASE IF EXISTS "{synth_db}" WITH (FORCE);')
        except Exception as _drop_exc:
            warnings.warn(f"test_billing_policy failed to drop {synth_db}: {_drop_exc}")


def test_billing_policy_defaults_and_backfill(bill_env):
    """Verify billing policy defaults & backfill on synthetic tenant, eemp, and auslob."""
    synth_slug = bill_env["synth_slug"]
    synth_hdrs = bill_env["synth_headers"]

    with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
        with mconn.cursor() as cur:
            for slug in (synth_slug, "eemp", "auslob"):
                cur.execute(
                    """
                    SELECT billing_mode, monthly_cycle_anchor, grace_days,
                           credit_limit_usd, billing_status, free_client_quota
                    FROM eemp.tenants
                    WHERE slug = %s;
                    """,
                    (slug,),
                )
                row = cur.fetchone()
                assert row is not None, f"Tenant {slug} missing in eemp.tenants"
                assert row[0] in ("prepaid", "postpaid")
                assert 1 <= int(row[1]) <= 28
                assert int(row[2]) >= 0
                assert Decimal(str(row[3])) >= Decimal("0.00")
                assert row[4] in ("active", "grace", "suspended")
                assert int(row[5]) >= 1

                cur.execute(
                    "SELECT credits_balance, is_unlocked FROM eemp.ai_credit_balance WHERE agency_slug = %s;",
                    (slug,),
                )
                assert cur.fetchone() is not None, f"Tenant {slug} missing ai_credit_balance row"

    st_ai, ai_snap = http_req("GET", f"/api/workspaces/{synth_slug}/ai-billing", headers=synth_hdrs)
    assert st_ai == 200, f"GET ai-billing failed: {st_ai} {ai_snap}"
    pol = ai_snap.get("billingPolicy") or {}
    assert pol.get("billingMode") == "prepaid"
    assert pol.get("billingStatus") == "active"
    assert pol.get("freeClientQuota") == 1
    assert pol.get("activeClientsCount") == 0

    st_b, b_snap = http_req("GET", f"/api/tenants/{synth_slug}/billing", headers=synth_hdrs)
    assert st_b == 200
    assert (b_snap.get("billing") or {}).get("billingPolicy", {}).get("freeClientQuota") == 1


def test_free_one_client_marketing_allowance_and_quota_gate(bill_env):
    """Verify 1 free starter client + 1 free live-site audit on 0-credit tenant, and 402 gates beyond quota."""
    synth_slug = bill_env["synth_slug"]
    synth_hdrs = bill_env["synth_headers"]

    # 1. Create 1st client (free starter slot) -> 201 even with 0 credits
    st_c1, c1_data = http_req(
        "POST",
        "/api/workspace/clients",
        headers=synth_hdrs,
        body={
            "tenantSlug": synth_slug,
            "companyName": "Starter Free Client Co",
            "websiteUrl": "https://marketing-ye.online/health",
            "industry": "Digital Services",
        },
    )
    assert st_c1 == 201, f"1st free starter client creation failed: {st_c1} {c1_data}"
    assert c1_data.get("freeStarterSlot") is True
    c1_id = c1_data["client"]["customerId"]

    # 2. Live-site inspection for the 1st free starter client -> 200 (0 credits charged)
    st_ins1, ins1 = http_req(
        "POST",
        "/api/inspect-site",
        headers=synth_hdrs,
        body={
            "tenantSlug": synth_slug,
            "clientId": c1_id,
            "url": "https://marketing-ye.online/health",
        },
    )
    assert st_ins1 == 200, f"1st free starter inspect-site failed: {st_ins1} {ins1}"
    assert ins1.get("audit", {}).get("url") == "https://marketing-ye.online/health"

    # Confirm freeStarterAuditsUsed == 1
    st_ai, ai_snap = http_req("GET", f"/api/workspaces/{synth_slug}/ai-billing", headers=synth_hdrs)
    assert st_ai == 200
    assert ai_snap["billingPolicy"]["freeStarterAuditsUsed"] == 1
    assert ai_snap["billingPolicy"]["activeClientsCount"] == 1

    # 3. 2nd live-site inspection for the same client (still 0 credits) -> 402 AI_CREDITS_REQUIRED
    st_ins2, ins2 = http_req(
        "POST",
        "/api/inspect-site",
        headers=synth_hdrs,
        body={
            "tenantSlug": synth_slug,
            "clientId": c1_id,
            "url": "https://marketing-ye.online/health",
        },
    )
    assert st_ins2 == 402, f"Expected 402 on 2nd audit without credits, got {st_ins2}: {ins2}"
    assert isinstance(ins2.get("detail"), dict) and ins2["detail"].get("code") == "AI_CREDITS_REQUIRED"

    # 4. Creating a 2nd client while still unpaid/0-credit -> 402 FREE_CLIENT_QUOTA_EXCEEDED
    st_c2, c2_data = http_req(
        "POST",
        "/api/workspace/clients",
        headers=synth_hdrs,
        body={
            "tenantSlug": synth_slug,
            "companyName": "Second Paid Client Co",
            "websiteUrl": "https://example.com",
        },
    )
    assert st_c2 == 402, f"Expected 402 FREE_CLIENT_QUOTA_EXCEEDED on 2nd client, got {st_c2}: {c2_data}"
    assert isinstance(c2_data.get("detail"), dict) and c2_data["detail"].get("code") == "FREE_CLIENT_QUOTA_EXCEEDED"


def test_postpaid_mode_credit_limit_monthly_lock_and_auto_unlock(bill_env):
    """Verify postpaid mode, credit limit enforcement, monthly overdue suspension, read-only/payment availability, and idempotent auto-unlock settlement."""
    synth_slug = bill_env["synth_slug"]
    synth_hdrs = bill_env["synth_headers"]
    adm_hdrs = bill_env["admin_headers"]

    # 1. Switch synthetic tenant to postpaid with $1.00 credit limit and 5 grace days
    st_p, p_data = http_req(
        "PATCH",
        f"/api/platform/tenants/{synth_slug}/billing-policy",
        headers=adm_hdrs,
        body={
            "billingMode": "postpaid",
            "creditLimitUsd": 1.00,
            "graceDays": 5,
            "monthlyCycleAnchor": 1,
        },
    )
    assert st_p == 200, f"Policy update to postpaid failed: {st_p} {p_data}"
    assert p_data["billingPolicy"]["billingMode"] == "postpaid"
    assert p_data["billingPolicy"]["creditLimitUsd"] == pytest.approx(1.0, abs=0.001)

    # 2. Guarded AI execution succeeds in postpaid mode and accrues postpaidUnpaidUsd
    st_ex1, ex1 = http_req(
        "POST",
        f"/api/workspaces/{synth_slug}/ai-billing/execute-guarded",
        headers=synth_hdrs,
        body={"toolKey": "url_audit"},
    )
    assert st_ex1 == 200, f"Postpaid guarded execution failed: {st_ex1} {ex1}"
    assert ex1["settlement"]["billingMode"] == "postpaid"
    charged_usd = float(ex1["settlement"]["postpaidChargedUsd"])
    assert charged_usd > 0

    # 3. Lower creditLimitUsd below accrued balance -> 402 POSTPAID_CREDIT_LIMIT_EXCEEDED
    st_lim, _ = http_req(
        "PATCH",
        f"/api/platform/tenants/{synth_slug}/billing-policy",
        headers=adm_hdrs,
        body={"creditLimitUsd": 0.01},
    )
    assert st_lim == 200
    st_over, over_data = http_req(
        "POST",
        f"/api/workspaces/{synth_slug}/ai-billing/execute-guarded",
        headers=synth_hdrs,
        body={"toolKey": "url_audit"},
    )
    assert st_over == 402, f"Expected 402 POSTPAID_CREDIT_LIMIT_EXCEEDED, got {st_over}: {over_data}"
    assert isinstance(over_data.get("detail"), dict) and over_data["detail"].get("code") == "POSTPAID_CREDIT_LIMIT_EXCEEDED"

    # 4. Restore credit limit to $5.00, set billingDueAt to 10 days ago (past 5-day grace), evaluate cycles -> suspended
    past_due_iso = (datetime.now(timezone.utc) - timedelta(days=10)).isoformat()
    st_due, due_data = http_req(
        "PATCH",
        f"/api/platform/tenants/{synth_slug}/billing-policy",
        headers=adm_hdrs,
        body={"creditLimitUsd": 5.00, "billingDueAt": past_due_iso},
    )
    assert st_due == 200
    st_ev, ev_data = http_req(
        "POST",
        "/api/platform/billing/evaluate-cycles",
        headers=adm_hdrs,
        body={"tenantSlug": synth_slug},
    )
    assert st_ev == 200
    assert ev_data["evaluated"][0]["billingStatus"] == "suspended"

    # 5. While suspended: paid AI generation & automated publishing are blocked (402 BILLING_SUSPENDED)
    st_s_ai, s_ai = http_req(
        "POST",
        "/api/inspect-site",
        headers=synth_hdrs,
        body={"tenantSlug": synth_slug, "url": "https://marketing-ye.online/health"},
    )
    assert st_s_ai == 402
    assert isinstance(s_ai.get("detail"), dict) and s_ai["detail"].get("code") == "BILLING_SUSPENDED"

    st_s_pub, s_pub = http_req(
        "POST",
        "/api/publish-webhook",
        headers=synth_hdrs,
        body={"tenantSlug": synth_slug, "webhookUrl": "https://example.com/hook", "payload": {}},
    )
    assert st_s_pub == 402
    assert isinstance(s_pub.get("detail"), dict) and s_pub["detail"].get("code") == "BILLING_SUSPENDED"

    # 6. While suspended: read-only views/reports and payment proof submission remain UNLOCKED
    st_ro1, ro1 = http_req("GET", f"/api/workspaces/{synth_slug}/ai-billing", headers=synth_hdrs)
    assert st_ro1 == 200 and ro1["billingPolicy"]["billingStatus"] == "suspended"

    st_ro2, _ = http_req("GET", f"/api/commerce/reports/trial-balance?tenantSlug={synth_slug}", headers=synth_hdrs)
    assert st_ro2 == 200

    st_pay_sub, _ = http_req(
        "POST",
        f"/api/workspaces/{synth_slug}/ai-billing/submissions",
        headers={**synth_hdrs, "Idempotency-Key": f"idem-susp-sub-{secrets.token_hex(5)}"},
        body={
            "paymentMethod": "bank_transfer",
            "amountUsd": charged_usd,
            "currency": "USD",
            "referenceCode": "SUSP-SETTLE-REF-01",
        },
    )
    assert st_pay_sub == 201

    # 7. Idempotent settlement via POST /api/platform/billing/settle auto-unlocks & posts balanced GL entry
    idem_stl = f"idem-stl-{secrets.token_hex(6)}"
    bill_env["tracked_eemp_idem_keys"].append(idem_stl)
    bill_env["tracked_eemp_idem_keys"].append(f"gl_sync:billing_settle:{idem_stl}")

    st_stl1, stl1 = http_req(
        "POST",
        "/api/platform/billing/settle",
        headers={**adm_hdrs, "Idempotency-Key": idem_stl},
        body={
            "tenantSlug": synth_slug,
            "amountUsd": charged_usd,
            "paymentMethod": "bank_transfer",
            "referenceCode": f"STL-QA-{synth_slug[-4:].upper()}",
        },
    )
    assert st_stl1 == 200, f"Billing settlement failed: {st_stl1} {stl1}"
    assert stl1["autoUnlocked"] is True
    assert stl1["billingPolicy"]["billingStatus"] == "active"
    assert stl1["billingPolicy"]["postpaidUnpaidUsd"] == pytest.approx(0.0, abs=0.001)
    assert stl1.get("glSync", {}).get("synced") is True

    # Replay with same Idempotency-Key returns identical response without duplicate GL entry
    st_stl2, stl2 = http_req(
        "POST",
        "/api/platform/billing/settle",
        headers={**adm_hdrs, "Idempotency-Key": idem_stl},
        body={
            "tenantSlug": synth_slug,
            "amountUsd": charged_usd,
            "paymentMethod": "bank_transfer",
            "referenceCode": f"STL-QA-{synth_slug[-4:].upper()}",
        },
    )
    assert st_stl2 == 200
    assert stl2["glSync"]["jeId"] == stl1["glSync"]["jeId"]

    # Governance audit log records suspension and auto-unlock in tenant workspace audit logs
    st_aud, aud_data = http_req("GET", f"/api/workspaces/{synth_slug}/audit-logs?limit=25", headers=synth_hdrs)
    assert st_aud == 200
    actions = [x.get("action") for x in (aud_data.get("logs") or [])]
    assert "billing.account_suspended" in actions
    assert "billing.account_auto_unlocked" in actions

    # 8. Post-unlock: AI execution works again (200)
    st_ex2, ex2 = http_req(
        "POST",
        f"/api/workspaces/{synth_slug}/ai-billing/execute-guarded",
        headers=synth_hdrs,
        body={"toolKey": "url_audit"},
    )
    assert st_ex2 == 200, f"Expected 200 after auto-unlock, got {st_ex2}: {ex2}"


def test_billing_policy_cross_tenant_isolation(bill_env):
    """Strict 401/403 isolation across platform billing policy endpoints and cross-tenant billing reads."""
    synth_slug = bill_env["synth_slug"]
    synth_hdrs = bill_env["synth_headers"]

    # Unauthenticated -> 401/403
    st_u1, _ = http_req("GET", f"/api/workspaces/{synth_slug}/ai-billing")
    assert st_u1 == 401
    st_u2, _ = http_req(
        "PATCH",
        f"/api/platform/tenants/{synth_slug}/billing-policy",
        headers={"X-Requested-With": "XMLHttpRequest"},
        body={"billingMode": "postpaid"},
    )
    assert st_u2 in (401, 403)

    # Non-super-admin (synthetic tenant admin) cannot call super-admin policy/cycle/settle endpoints -> 403
    for method, path, body in (
        ("PATCH", f"/api/platform/tenants/{synth_slug}/billing-policy", {"billingMode": "postpaid"}),
        ("POST", "/api/platform/billing/evaluate-cycles", {"tenantSlug": synth_slug}),
        ("POST", "/api/platform/billing/settle", {"tenantSlug": synth_slug, "amountUsd": 1.0}),
    ):
        st, _ = http_req(method, path, headers=synth_hdrs, body=body)
        assert st == 403, f"Expected 403 for tenant admin calling {method} {path}, got {st}"

    # Synthetic tenant admin cannot read auslob or eemp billing endpoints -> 403
    for target in ("auslob", "eemp"):
        for path in (f"/api/workspaces/{target}/ai-billing", f"/api/tenants/{target}/billing"):
            st, _ = http_req("GET", path, headers={**synth_hdrs, "X-Tenant-Slug": target})
            assert st == 403, f"Expected 403 cross-tenant read on {path}, got {st}"
