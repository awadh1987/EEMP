"""P1 Accounting Phase 2 Governance, Periods, IFRS 15 & Live GL Sync Test Suite.

Covers DEF-05, DEF-06, DEF-07, DEF-11 against live EEMP service (127.0.0.1:8110):
  1. Accounting period locking (closed / locked) rejects JEs, invoices, and expenses (409)
  2. Year-end closing preview + execution into Retained Earnings (3010) + duplicate close block (409)
  3. Governance audit logs (eemp.governance_audit_logs) & created_by actor metadata
  4. Granular RBAC (staff cannot reverse/approve/lock) + Maker-Checker SoD (creator cannot self-approve -> 403)
  5. Journal reversal (negated lines, double-reversal -> 409)
  6. IFRS 15 Deferred SaaS Revenue (2200) + /api/commerce/revenue/recognize (DR 2200 / CR 4010)
  7. Idempotent live GL sync for client_payments (AR settlement & direct) and subscription_payments (annual -> 2200)
  8. Strict multi-tenant (eemp vs auslob) & portal-client 401/403 isolation on all Phase 2 endpoints
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal
import hashlib
import json
import os
from pathlib import Path
import secrets
import sys
import time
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


def http_req(
    method: str,
    path: str,
    headers: dict[str, str] | None = None,
    body: dict | None = None,
    timeout: int = 30,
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
def p2_env():
    """Creates primary super_admin, secondary finance_manager (for SoD), low-priv staff, and portal client sessions."""
    test_start_dt = datetime.now(timezone.utc) - timedelta(seconds=2)
    test_start_ms = int(test_start_dt.timestamp() * 1000)
    raw_admin_tok = "eemp_a_" + secrets.token_urlsafe(32)
    raw_refresh_tok = "eemp_r_" + secrets.token_urlsafe(32)
    admin_sess_id = "pytest_p2_adm_" + secrets.token_hex(8)

    temp_portal_user_ids: list[str] = []
    temp_portal_hashes: list[str] = []
    temp_client_payment_ids: list[int] = []
    temp_sub_payment_ids: list[int] = []

    with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
        with mconn.cursor() as cur:
            cur.execute(
                "SELECT id, email FROM eemp.auth_users WHERE status = 'active' ORDER BY created_at ASC LIMIT 1;"
            )
            admin_uid, admin_email = cur.fetchone()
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

    # Secondary finance_manager (for Maker-Checker approval) + low-privilege staff (for RBAC test) + portal client
    checker_uid = "pu_p2_chk_" + secrets.token_hex(6)
    staff_uid = "pu_p2_stf_" + secrets.token_hex(6)
    checker_email = f"checker_{secrets.token_hex(4)}@eemp.test"
    staff_email = f"staff_{secrets.token_hex(4)}@eemp.test"
    portal_tok = ""

    with eemp_api.connect_tenant_db("eemp") as conn:
        eemp_api._ensure_commerce_accounting_schema(conn, "eemp")
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.portal_users (id, tenant_slug, email, full_name, password_hash, salt, role, status, customer_id)
                VALUES (%s, 'eemp', %s, 'Finance Checker', 'qa_unused', 'qa_salt', 'finance_manager', 'active', '');
                """,
                (checker_uid, checker_email),
            )
            temp_portal_user_ids.append(checker_uid)
            cur.execute(
                """
                INSERT INTO eemp.portal_users (id, tenant_slug, email, full_name, password_hash, salt, role, status, customer_id)
                VALUES (%s, 'eemp', %s, 'Junior Staff', 'qa_unused', 'qa_salt', 'strategist', 'active', '');
                """,
                (staff_uid, staff_email),
            )
            temp_portal_user_ids.append(staff_uid)
            cur.execute("SELECT id FROM eemp.portal_users WHERE role = 'client' AND status = 'active' LIMIT 1;")
            pu = cur.fetchone()
            if pu:
                portal_tok = eemp_api._create_portal_session(conn, pu[0], "eemp")
                temp_portal_hashes.append(hashlib.sha256(portal_tok.encode("utf-8")).hexdigest())
        checker_tok = eemp_api._create_portal_session(conn, checker_uid, "eemp")
        staff_tok = eemp_api._create_portal_session(conn, staff_uid, "eemp")
        temp_portal_hashes.append(hashlib.sha256(checker_tok.encode("utf-8")).hexdigest())
        temp_portal_hashes.append(hashlib.sha256(staff_tok.encode("utf-8")).hexdigest())
        conn.commit()

    def _hdr(tok: str, slug: str = "eemp", auth_slug: str | None = None) -> dict[str, str]:
        d = {
            "Authorization": f"Bearer {tok}",
            "X-Tenant-Slug": slug,
            "X-Requested-With": "XMLHttpRequest",
        }
        if auth_slug:
            d["X-Tenant-Auth-Slug"] = auth_slug
        return d

    try:
        yield {
            "admin_email": admin_email,
            "admin_token": raw_admin_tok,
            "admin_headers": _hdr(raw_admin_tok),
            "checker_email": checker_email,
            "checker_headers": _hdr(checker_tok, "eemp", "eemp"),
            "staff_email": staff_email,
            "staff_headers": _hdr(staff_tok, "eemp", "eemp"),
            "portal_token": portal_tok,
            "test_start_dt": test_start_dt,
            "test_start_ms": test_start_ms,
            "client_payment_ids": temp_client_payment_ids,
            "sub_payment_ids": temp_sub_payment_ids,
        }
    finally:
        with eemp_api.connect_tenant_db("eemp") as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "DELETE FROM eemp.accounting_invoices WHERE tenant_slug = 'eemp' AND created_at_ms >= %s;",
                    (test_start_ms,),
                )
                cur.execute(
                    "DELETE FROM eemp.accounting_expenses WHERE tenant_slug = 'eemp' AND created_at_ms >= %s;",
                    (test_start_ms,),
                )
                cur.execute(
                    "DELETE FROM eemp.accounting_journal_entries WHERE tenant_slug = 'eemp' AND created_at_ms >= %s;",
                    (test_start_ms,),
                )
                cur.execute(
                    "DELETE FROM eemp.accounting_idempotency WHERE tenant_slug = 'eemp' AND created_at_ms >= %s;",
                    (test_start_ms,),
                )
                cur.execute(
                    "DELETE FROM eemp.accounting_periods WHERE tenant_slug = 'eemp' AND updated_at_ms >= %s;",
                    (test_start_ms,),
                )
                cur.execute(
                    "DELETE FROM eemp.governance_audit_logs WHERE workspace_slug = 'eemp' AND created_at >= %s;",
                    (test_start_dt,),
                )
                for cpid in temp_client_payment_ids:
                    cur.execute("DELETE FROM eemp.client_payments WHERE id = %s;", (cpid,))
                cur.execute("SELECT COUNT(*) FROM eemp.accounting_journal_entries WHERE tenant_slug = 'eemp';")
                if int(cur.fetchone()[0]) == 0:
                    cur.execute("DELETE FROM eemp.accounting_doc_sequences WHERE tenant_slug = 'eemp';")
                for h in temp_portal_hashes:
                    cur.execute("DELETE FROM eemp.portal_sessions WHERE token_hash = %s;", (h,))
                for uid in temp_portal_user_ids:
                    cur.execute("DELETE FROM eemp.portal_users WHERE id = %s;", (uid,))
            conn.commit()
        with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
            with mconn.cursor() as cur:
                for spid in temp_sub_payment_ids:
                    cur.execute("DELETE FROM eemp.subscription_payments WHERE id = %s;", (spid,))
                cur.execute("DELETE FROM eemp.auth_sessions WHERE id = %s;", (admin_sess_id,))
            mconn.commit()


def test_period_lock_blocks_postings(p2_env):
    """DEF-06: Closed/locked accounting periods reject invoices, expenses, and manual JEs dated in that period."""
    adm = p2_env["admin_headers"]
    stf = p2_env["staff_headers"]

    # Junior staff cannot lock periods -> 403
    st_rb, _ = http_req(
        "POST",
        "/api/commerce/periods",
        headers=stf,
        body={"tenantSlug": "eemp", "periodYm": "2025-11", "status": "locked"},
    )
    assert st_rb == 403

    # Admin locks 2025-11
    st_lk, r_lk = http_req(
        "POST",
        "/api/commerce/periods",
        headers=adm,
        body={"tenantSlug": "eemp", "periodYm": "2025-11", "status": "locked"},
    )
    assert st_lk == 200 and r_lk["period"]["status"] == "locked"

    # Non-super-admin cannot reopen a locked period -> 409
    st_reopen_chk, _ = http_req(
        "POST",
        "/api/commerce/periods",
        headers=p2_env["checker_headers"],
        body={"tenantSlug": "eemp", "periodYm": "2025-11", "status": "open"},
    )
    assert st_reopen_chk == 409

    # Posting invoice, expense, and manual JE into locked 2025-11 must return 409
    st_inv, _ = http_req(
        "POST",
        "/api/commerce/invoices",
        headers=adm,
        body={
            "tenantSlug": "eemp",
            "companyName": "Locked Period Co",
            "issuedDate": "2025-11-15",
            "lineItems": [{"description": "Audit", "qty": 1, "unitPriceUsd": 100}],
        },
    )
    assert st_inv == 409

    st_exp, _ = http_req(
        "POST",
        "/api/commerce/expenses",
        headers=adm,
        body={
            "tenantSlug": "eemp",
            "vendor": "Locked Vendor",
            "amountUsd": 50,
            "date": "2025-11-20",
        },
    )
    assert st_exp == 409

    st_je, _ = http_req(
        "POST",
        "/api/commerce/journal-entries",
        headers=adm,
        body={
            "tenantSlug": "eemp",
            "description": "Backdated JE",
            "date": "2025-11-25",
            "lines": [
                {"accountCode": "1010", "debitUsd": 20, "creditUsd": 0},
                {"accountCode": "4020", "debitUsd": 0, "creditUsd": 20},
            ],
        },
    )
    assert st_je == 409


def test_year_end_closing_to_retained_earnings_3010(p2_env):
    """DEF-06: Year-end closing sweeps FY revenue & expenses into 3010 and blocks duplicate close."""
    adm = p2_env["admin_headers"]

    # Post 2024 revenue ($1,000) and expense ($350) -> net income = $650.00
    st1, _ = http_req(
        "POST",
        "/api/commerce/invoices",
        headers=adm,
        body={
            "tenantSlug": "eemp",
            "companyName": "FY2024 Client",
            "issuedDate": "2024-06-15",
            "taxRatePercent": 0,
            "lineItems": [{"description": "Annual Retainer", "qty": 1, "unitPriceUsd": 1000}],
        },
    )
    assert st1 == 201

    st2, _ = http_req(
        "POST",
        "/api/commerce/expenses",
        headers=adm,
        body={
            "tenantSlug": "eemp",
            "vendor": "FY2024 Cloud",
            "category": "cloud_domains",
            "amountUsd": 350,
            "date": "2024-07-01",
        },
    )
    assert st2 == 201

    # Preview FY-2024 closing
    st_p, prev = http_req("GET", "/api/commerce/closing/year-end-preview?tenantSlug=eemp&fiscalYear=2024", headers=adm)
    assert st_p == 200 and prev["alreadyClosed"] is False and prev["netIncomeUsd"] == 650.0

    # Execute FY-2024 closing
    st_x, res_x = http_req(
        "POST",
        "/api/commerce/closing/year-end",
        headers=adm,
        body={"tenantSlug": "eemp", "fiscalYear": 2024, "lockYear": True},
    )
    assert st_x == 201 and res_x["ok"] is True and res_x["netIncomeUsd"] == 650.0
    assert len(res_x["lockedPeriods"]) == 12

    # Verify 3010 Retained Earnings increased by 650.00 and FY-2024 revenue/expense net to 0.00
    st_tb, tb24 = http_req(
        "GET",
        "/api/commerce/reports/trial-balance?tenantSlug=eemp&fromDate=2024-01-01&toDate=2024-12-31",
        headers=adm,
    )
    assert st_tb == 200 and tb24["isBalanced"] is True
    by_code = {r["code"]: r["balanceUsd"] for r in tb24["rows"]}
    assert by_code["3010"] == 650.0
    assert by_code["4020"] == 0.0
    assert by_code["5020"] == 0.0

    # Duplicate close for FY-2024 -> 409
    st_dup, _ = http_req(
        "POST",
        "/api/commerce/closing/year-end",
        headers=adm,
        body={"tenantSlug": "eemp", "fiscalYear": 2024},
    )
    assert st_dup == 409


def test_maker_checker_sod_reversal_and_audit_logs(p2_env):
    """DEF-11: Pending JE excluded from TB until approved by distinct user (SoD); reversal works & blocks double-reverse; audit logs recorded."""
    adm = p2_env["admin_headers"]
    chk = p2_env["checker_headers"]
    stf = p2_env["staff_headers"]

    # Baseline 1010 Cash balance before pending JE
    _, tb_before = http_req("GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=adm)
    cash_before = Decimal(str(next(r["balanceUsd"] for r in tb_before["rows"] if r["code"] == "1010")))

    # Admin submits JE requiring Maker-Checker approval ($125.00)
    st_sub, r_sub = http_req(
        "POST",
        "/api/commerce/journal-entries",
        headers=adm,
        body={
            "tenantSlug": "eemp",
            "description": "Maker-Checker test JE",
            "requireApproval": True,
            "lines": [
                {"accountCode": "1010", "debitUsd": "125.00", "creditUsd": 0},
                {"accountCode": "4020", "debitUsd": 0, "creditUsd": "125.00"},
            ],
        },
    )
    assert st_sub == 201 and r_sub["entry"]["status"] == "pending_approval"
    je_id = r_sub["entry"]["id"]
    assert r_sub["entry"]["createdBy"].lower() == p2_env["admin_email"].lower()

    # Pending JE must NOT affect SQL Trial Balance yet
    _, tb_mid = http_req("GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=adm)
    cash_mid = Decimal(str(next(r["balanceUsd"] for r in tb_mid["rows"] if r["code"] == "1010")))
    assert cash_mid == cash_before

    # Self-approval by creator -> 403 Maker-Checker violation
    st_self, _ = http_req(
        "POST", f"/api/commerce/journal-entries/{je_id}/approve", headers=adm, body={"tenantSlug": "eemp"}
    )
    assert st_self == 403

    # Junior staff cannot approve -> 403 RBAC
    st_stf, _ = http_req(
        "POST", f"/api/commerce/journal-entries/{je_id}/approve", headers=stf, body={"tenantSlug": "eemp"}
    )
    assert st_stf == 403

    # Second distinct Finance Manager approves -> 200 & enters Trial Balance
    st_app, r_app = http_req(
        "POST", f"/api/commerce/journal-entries/{je_id}/approve", headers=chk, body={"tenantSlug": "eemp"}
    )
    assert st_app == 200 and r_app["entry"]["status"] == "posted"
    assert r_app["entry"]["approvedBy"].lower() == p2_env["checker_email"].lower()

    _, tb_after = http_req("GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=adm)
    cash_after = Decimal(str(next(r["balanceUsd"] for r in tb_after["rows"] if r["code"] == "1010")))
    assert cash_after == cash_before + Decimal("125.00")

    # Junior staff cannot reverse -> 403; Finance Manager reverses -> 201; second reverse -> 409
    st_rv_stf, _ = http_req(
        "POST", f"/api/commerce/journal-entries/{je_id}/reverse", headers=stf, body={"tenantSlug": "eemp", "reason": "No perm"}
    )
    assert st_rv_stf == 403

    st_rv, r_rv = http_req(
        "POST", f"/api/commerce/journal-entries/{je_id}/reverse", headers=chk, body={"tenantSlug": "eemp", "reason": "QA reversal"}
    )
    assert st_rv == 201 and r_rv["entry"]["reversedEntryId"] == je_id

    st_rv2, _ = http_req(
        "POST", f"/api/commerce/journal-entries/{je_id}/reverse", headers=chk, body={"tenantSlug": "eemp", "reason": "Double"}
    )
    assert st_rv2 == 409

    # Cash back to cash_before after reversal
    _, tb_rev = http_req("GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=adm)
    cash_rev = Decimal(str(next(r["balanceUsd"] for r in tb_rev["rows"] if r["code"] == "1010")))
    assert cash_rev == cash_before

    # Verify governance_audit_logs captured submit, approve, and reverse
    with eemp_api.connect_tenant_db("eemp") as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT action FROM eemp.governance_audit_logs WHERE workspace_slug = 'eemp' AND created_at >= %s;",
                (p2_env["test_start_dt"],),
            )
            actions = {r[0] for r in cur.fetchall()}
    assert {"accounting.journal.submit", "accounting.journal.approve", "accounting.journal.reverse", "accounting.period.update", "accounting.closing.year_end"}.issubset(actions)


def test_ifrs15_deferred_saas_revenue_and_recognition(p2_env):
    """DEF-07: Annual SaaS invoice credits 2200 Deferred Revenue; /revenue/recognize transfers monthly tranche to 4010."""
    adm = p2_env["admin_headers"]
    _, tb0 = http_req("GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=adm)
    def0 = Decimal(str(next(r["balanceUsd"] for r in tb0["rows"] if r["code"] == "2200")))
    rev0 = Decimal(str(next(r["balanceUsd"] for r in tb0["rows"] if r["code"] == "4010")))

    # Issue 12-month SaaS invoice for $1,200 (0% tax for clean tranche check)
    st_i, r_i = http_req(
        "POST",
        "/api/commerce/invoices",
        headers=adm,
        body={
            "tenantSlug": "eemp",
            "companyName": "Annual SaaS Corp",
            "engagementModel": "saas",
            "deferredMonths": 12,
            "taxRatePercent": 0,
            "lineItems": [{"description": "Annual Enterprise Plan", "qty": 1, "unitPriceUsd": "1200.00"}],
        },
    )
    assert st_i == 201 and r_i["invoice"]["deferred"] is True
    inv_id = r_i["invoice"]["id"]

    # 2200 increased by 1200.00; 4010 unchanged
    _, tb1 = http_req("GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=adm)
    assert Decimal(str(next(r["balanceUsd"] for r in tb1["rows"] if r["code"] == "2200"))) == def0 + Decimal("1200.00")
    assert Decimal(str(next(r["balanceUsd"] for r in tb1["rows"] if r["code"] == "4010"))) == rev0

    # Recognize 1 monthly tranche ($100.00 default = 1200/12)
    idem_rec = f"pytest-rec-{secrets.token_hex(6)}"
    st_r1, r_r1 = http_req(
        "POST",
        "/api/commerce/revenue/recognize",
        headers={**adm, "Idempotency-Key": idem_rec},
        body={"tenantSlug": "eemp", "invoiceId": inv_id},
    )
    assert st_r1 == 201 and r_r1["recognizedUsd"] == 100.0

    # Idempotent replay must not double-recognize
    st_r2, r_r2 = http_req(
        "POST",
        "/api/commerce/revenue/recognize",
        headers={**adm, "Idempotency-Key": idem_rec},
        body={"tenantSlug": "eemp", "invoiceId": inv_id},
    )
    assert st_r2 == 201 and r_r2["entry"]["id"] == r_r1["entry"]["id"]

    _, tb2 = http_req("GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=adm)
    assert Decimal(str(next(r["balanceUsd"] for r in tb2["rows"] if r["code"] == "2200"))) == def0 + Decimal("1100.00")
    assert Decimal(str(next(r["balanceUsd"] for r in tb2["rows"] if r["code"] == "4010"))) == rev0 + Decimal("100.00")

    # Over-recognition guard -> 400
    st_over, _ = http_req(
        "POST",
        "/api/commerce/revenue/recognize",
        headers=adm,
        body={"tenantSlug": "eemp", "invoiceId": inv_id, "amountUsd": "1200.00"},
    )
    assert st_over == 400


def test_idempotent_client_and_subscription_payments_gl_sync(p2_env):
    """DEF-05: Approving client_payments and subscription_payments idempotently posts balanced JEs."""
    adm = p2_env["admin_headers"]

    # 1. Client payment linked to an issued invoice settles AR (1100) idempotently
    st_inv, r_inv = http_req(
        "POST",
        "/api/commerce/invoices",
        headers=adm,
        body={
            "tenantSlug": "eemp",
            "companyName": "Portal Pay Co",
            "taxRatePercent": 0,
            "lineItems": [{"description": "Campaign Sprint", "qty": 1, "unitPriceUsd": "300.00"}],
        },
    )
    assert st_inv == 201
    inv_num = r_inv["invoice"]["invoiceNumber"]

    with eemp_api.connect_tenant_db("eemp") as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.client_payments
                    (payment_code, tenant_slug, customer_id, customer_email, invoice_ref, amount_usd, currency, amount_local, payment_method, reference_code, status)
                VALUES (%s, 'eemp', 'CUST-EEMP-EVENTS', 'marketing@events-ye.services', %s, 300.00, 'USD', 300.00, 'bank_iban', 'REF-CP-1', 'pending')
                RETURNING id;
                """,
                (f"CP-QA-{secrets.token_hex(4)}", inv_num),
            )
            cp_id = int(cur.fetchone()[0])
            p2_env["client_payment_ids"].append(cp_id)
        conn.commit()

    st_cp1, r_cp1 = http_req(
        "PATCH", f"/api/tenants/eemp/client-payments/{cp_id}", headers=adm, body={"status": "paid"}
    )
    assert st_cp1 == 200 and r_cp1["glSync"]["synced"] is True and r_cp1["glSync"]["creditAccount"] == "1100"

    # Re-approving same client payment must NOT create a second JE
    st_cp2, r_cp2 = http_req(
        "PATCH", f"/api/tenants/eemp/client-payments/{cp_id}", headers=adm, body={"status": "paid"}
    )
    assert st_cp2 == 200 and r_cp2["glSync"]["jeId"] == r_cp1["glSync"]["jeId"]

    # 2. Annual subscription payment approval posts to 2200 Deferred Revenue idempotently
    with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
        with mconn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO eemp.subscription_payments
                    (payment_code, tenant_slug, tier, billing_cycle, amount_usd, currency, amount_local, payment_method, reference_code, status, submitted_by_email)
                VALUES (%s, 'eemp', 'pro', 'annual', 600.00, 'USD', 600.00, 'card_ref', 'REF-SUB-1', 'pending', 'test@eemp.test')
                RETURNING id;
                """,
                (f"SUB-QA-{secrets.token_hex(4)}",),
            )
            sp_id = int(cur.fetchone()[0])
            p2_env["sub_payment_ids"].append(sp_id)
        mconn.commit()

    st_sp1, r_sp1 = http_req(
        "PATCH", f"/api/platform/billing/payments/{sp_id}", headers=adm, body={"status": "paid"}
    )
    assert st_sp1 == 200 and r_sp1["glSync"]["synced"] is True and r_sp1["glSync"]["creditAccount"] == "2200"

    st_sp2, r_sp2 = http_req(
        "PATCH", f"/api/platform/billing/payments/{sp_id}", headers=adm, body={"status": "paid"}
    )
    assert st_sp2 == 200 and r_sp2["glSync"]["jeId"] == r_sp1["glSync"]["jeId"]


def test_phase2_tenant_and_portal_isolation(p2_env):
    """Strict 401/403 isolation across all new Phase 2 endpoints (unauth, auslob cross-tenant, portal client)."""
    adm_tok = p2_env["admin_token"]
    portal_tok = p2_env["portal_token"]

    for method, path, body in (
        ("GET", "/api/commerce/periods?tenantSlug=eemp", None),
        ("POST", "/api/commerce/periods", {"tenantSlug": "eemp", "periodYm": "2026-01", "status": "closed"}),
        ("GET", "/api/commerce/closing/year-end-preview?tenantSlug=eemp&fiscalYear=2026", None),
        ("POST", "/api/commerce/closing/year-end", {"tenantSlug": "eemp", "fiscalYear": 2026}),
        ("POST", "/api/commerce/revenue/recognize", {"tenantSlug": "eemp", "amountUsd": 10}),
    ):
        st_u, _ = http_req(method, path, headers={"X-Tenant-Slug": "eemp"}, body=body)
        assert st_u == 401, f"Unauth {method} {path} got {st_u}"

        if portal_tok:
            st_p, _ = http_req(
                method,
                path,
                headers={"Authorization": f"Bearer {portal_tok}", "X-Tenant-Slug": "eemp", "X-Tenant-Auth-Slug": "eemp"},
                body=body,
            )
            assert st_p == 403, f"Portal {method} {path} got {st_p}"

    for method, path, body in (
        ("GET", "/api/commerce/periods?tenantSlug=auslob", None),
        ("POST", "/api/commerce/periods", {"tenantSlug": "auslob", "periodYm": "2026-01", "status": "closed"}),
        ("GET", "/api/commerce/closing/year-end-preview?tenantSlug=auslob&fiscalYear=2026", None),
        ("POST", "/api/commerce/closing/year-end", {"tenantSlug": "auslob", "fiscalYear": 2026}),
        ("POST", "/api/commerce/revenue/recognize", {"tenantSlug": "auslob", "amountUsd": 10}),
    ):
        st_xt, _ = http_req(
            method,
            path,
            headers={"Authorization": f"Bearer {adm_tok}", "X-Tenant-Slug": "auslob", "X-Requested-With": "XMLHttpRequest"},
            body=body,
        )
        assert st_xt == 403, f"Cross-tenant auslob {method} {path} got {st_xt}"
