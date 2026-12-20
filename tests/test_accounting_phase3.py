"""P2 Accounting Phase 3 Cash Flow (IAS 7), AP Sub-Ledger, Bank Reconciliation & IAS 21 FX Test Suite.

Covers against live EEMP service (127.0.0.1:8110):
  1. IAS 7 SQL Cash Flow statement (/reports/cash-flow + snapshot.cashFlow) & CSV/JSON export (/reports/export)
  2. AP Sub-Ledger: vendor bill (DR Expense / CR 2050 AP), partial/full payment (DR 2050 / CR Cash), & AP aging buckets
  3. Bank Reconciliation: statement import, exact line match to accounting_journal_lines, double-match block (409), 0.00 variance
  4. IAS 21 Multi-Currency FX: missing FX rate rejected (400, no silent fallback), stored FX rates, realized FX gain (4090) & loss (5090), and unrealized FX revaluation
  5. Strict multi-tenant (eemp vs auslob) & portal-client 401/403 isolation across all Phase 3 endpoints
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
    expect_raw: bool = False,
    timeout: int = 30,
):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    req = urllib.request.Request(BASE_URL + path, data=data, method=method)
    if not expect_raw:
        req.add_header("Accept", "application/json")
    if body is not None:
        req.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            if expect_raw:
                return resp.status, raw, dict(resp.headers)
            return resp.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        if expect_raw:
            return e.code, raw, dict(e.headers)
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = raw
        return e.code, parsed


@pytest.fixture(scope="module")
def p3_env():
    """Creates admin + portal client sessions and cleans up all Phase 3 test rows on teardown."""
    test_start_dt = datetime.now(timezone.utc) - timedelta(seconds=2)
    test_start_ms = int(test_start_dt.timestamp() * 1000)
    raw_admin_tok = "eemp_a_" + secrets.token_urlsafe(32)
    raw_refresh_tok = "eemp_r_" + secrets.token_urlsafe(32)
    admin_sess_id = "pytest_p3_adm_" + secrets.token_hex(8)
    portal_hash = None

    with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
        with mconn.cursor() as cur:
            cur.execute("SELECT id FROM eemp.auth_users WHERE status = 'active' ORDER BY created_at ASC LIMIT 1;")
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

    portal_tok = ""
    with eemp_api.connect_tenant_db("eemp") as conn:
        eemp_api._ensure_commerce_accounting_schema(conn, "eemp")
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM eemp.portal_users WHERE role = 'client' AND status = 'active' LIMIT 1;")
            pu = cur.fetchone()
            if pu:
                portal_tok = eemp_api._create_portal_session(conn, pu[0], "eemp")
                portal_hash = hashlib.sha256(portal_tok.encode("utf-8")).hexdigest()
        conn.commit()

    admin_headers = {
        "Authorization": f"Bearer {raw_admin_tok}",
        "X-Tenant-Slug": "eemp",
        "X-Requested-With": "XMLHttpRequest",
    }
    try:
        yield {
            "admin_token": raw_admin_tok,
            "admin_headers": admin_headers,
            "portal_token": portal_tok,
            "test_start_ms": test_start_ms,
        }
    finally:
        with eemp_api.connect_tenant_db("eemp") as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "DELETE FROM eemp.accounting_bank_statements WHERE tenant_slug = 'eemp' AND created_at_ms >= %s;",
                    (test_start_ms,),
                )
                cur.execute(
                    "DELETE FROM eemp.accounting_vendor_bills WHERE tenant_slug = 'eemp' AND created_at_ms >= %s;",
                    (test_start_ms,),
                )
                cur.execute(
                    "DELETE FROM eemp.accounting_fx_rates WHERE tenant_slug = 'eemp' AND created_at_ms >= %s;",
                    (test_start_ms,),
                )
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
                    "DELETE FROM eemp.governance_audit_logs WHERE workspace_slug = 'eemp' AND created_at >= %s;",
                    (test_start_dt,),
                )
                cur.execute("SELECT COUNT(*) FROM eemp.accounting_journal_entries WHERE tenant_slug = 'eemp';")
                if int(cur.fetchone()[0]) == 0:
                    cur.execute("DELETE FROM eemp.accounting_doc_sequences WHERE tenant_slug = 'eemp';")
                if portal_hash:
                    cur.execute("DELETE FROM eemp.portal_sessions WHERE token_hash = %s;", (portal_hash,))
            conn.commit()
        with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
            with mconn.cursor() as cur:
                cur.execute("DELETE FROM eemp.auth_sessions WHERE id = %s;", (admin_sess_id,))
            mconn.commit()


def test_ias7_cash_flow_and_report_exports(p3_env):
    """IAS 7: Direct SQL Cash Flow statement + CSV/JSON report export hooks."""
    h = p3_env["admin_headers"]

    # Create & settle a $400 invoice (operating inflow +400) + log $120 expense (operating outflow -120)
    st_i, r_i = http_req(
        "POST",
        "/api/commerce/invoices",
        headers=h,
        body={
            "tenantSlug": "eemp",
            "companyName": "CashFlow Client",
            "taxRatePercent": 0,
            "lineItems": [{"description": "Advisory", "qty": 1, "unitPriceUsd": "400.00"}],
        },
    )
    assert st_i == 201
    inv_id = r_i["invoice"]["id"]

    st_p, _ = http_req(
        "POST",
        f"/api/commerce/invoices/{inv_id}/record-payment",
        headers=h,
        body={"tenantSlug": "eemp", "amountUsd": "400.00", "paymentMethod": "bank_transfer"},
    )
    assert st_p == 200

    st_e, _ = http_req(
        "POST",
        "/api/commerce/expenses",
        headers=h,
        body={"tenantSlug": "eemp", "vendor": "CF Cloud", "category": "cloud_domains", "amountUsd": "120.00"},
    )
    assert st_e == 201

    st_cf, cf = http_req("GET", "/api/commerce/reports/cash-flow?tenantSlug=eemp", headers=h)
    assert st_cf == 200 and cf["standard"] == "IAS 7" and cf["computedOnServer"] is True
    assert Decimal(str(cf["operating"]["netUsd"])) == Decimal("280.00")
    assert Decimal(str(cf["endingCashUsd"])) == Decimal("280.00")

    # Embedded in /api/commerce/snapshot
    st_s, snap = http_req("GET", "/api/commerce/snapshot?tenantSlug=eemp", headers=h)
    assert st_s == 200 and snap["cashFlow"]["endingCashUsd"] == 280.0

    # Export CSV & PDF-ready JSON
    for rep in ("trial_balance", "pnl", "balance_sheet", "cash_flow"):
        st_csv, csv_txt, hdrs = http_req(
            "GET", f"/api/commerce/reports/export?tenantSlug=eemp&report={rep}&format=csv", headers=h, expect_raw=True
        )
        assert st_csv == 200 and len(csv_txt.splitlines()) >= 2
        assert "text/csv" in hdrs.get("content-type", "").lower()

        st_js, js_obj = http_req(
            "GET", f"/api/commerce/reports/export?tenantSlug=eemp&report={rep}&format=json", headers=h
        )
        assert st_js == 200 and js_obj["pdfReady"] is True and js_obj["report"] == rep


def test_ap_vendor_bills_payment_and_aging(p3_env):
    """AP Sub-Ledger: Vendor bill (DR Expense / CR 2050), partial payment (DR 2050 / CR Cash), & AP aging buckets."""
    h = p3_env["admin_headers"]

    # Overdue bill (due 45 days ago -> days_31_60 bucket) for $500
    st_b1, r_b1 = http_req(
        "POST",
        "/api/commerce/ap/bills",
        headers={**h, "Idempotency-Key": f"p3-bill-1-{secrets.token_hex(4)}"},
        body={
            "tenantSlug": "eemp",
            "vendor": "Design Studio Vendor",
            "category": "contractors",
            "totalUsd": "500.00",
            "issuedDate": "2026-10-01",
            "dueDate": "2026-11-01",
        },
    )
    assert st_b1 == 201 and r_b1["bill"]["billNumber"].startswith("BILL-")
    bill_id = r_b1["bill"]["id"]

    # Partial payment of $200 -> remaining AP = $300
    st_pay, r_pay = http_req(
        "POST",
        f"/api/commerce/ap/bills/{bill_id}/pay",
        headers={**h, "Idempotency-Key": f"p3-bill-pay-{secrets.token_hex(4)}"},
        body={"tenantSlug": "eemp", "amountUsd": "200.00", "paymentMethod": "bank_transfer"},
    )
    assert st_pay == 200 and r_pay["status"] == "partial" and r_pay["remainingUsd"] == 300.0

    # Check AP aging as of 2026-12-20 (49 days past 2026-11-01 -> days_31_60)
    st_ag, ag = http_req("GET", "/api/commerce/ap/aging?tenantSlug=eemp&asOfDate=2026-12-20", headers=h)
    assert st_ag == 200 and ag["totalPayableUsd"] == 300.0
    assert ag["bucketsUsd"]["days_31_60"] == 300.0

    # Confirm Trial Balance account 2050 reflects $300.00 credit balance
    _, tb = http_req("GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=h)
    ap_row = next(r for r in tb["rows"] if r["code"] == "2050")
    assert ap_row["balanceUsd"] == 300.0


def test_bank_statement_import_matching_and_reconciliation(p3_env):
    """Bank Reconciliation: Import bank lines, match to accounting_journal_lines, reject double-match, verify 0.00 variance."""
    h = p3_env["admin_headers"]

    # Fetch unreconciled book lines on 1010 (from prior tests: +400, -120, -200)
    st_r0, rec0 = http_req("GET", "/api/commerce/bank/reconciliation?tenantSlug=eemp&accountCode=1010", headers=h)
    assert st_r0 == 200 and len(rec0["unreconciledBookLines"]) >= 3
    target_lines = rec0["unreconciledBookLines"]

    # Import matching bank statement lines for every unreconciled book line
    import_lines = [
        {"statementDate": ln["date"], "description": f"Bank match {ln['entryNumber']}", "reference": ln["entryNumber"], "amountUsd": ln["amountUsd"]}
        for ln in target_lines
    ]
    st_imp, r_imp = http_req(
        "POST",
        "/api/commerce/bank/statements",
        headers=h,
        body={"tenantSlug": "eemp", "accountCode": "1010", "lines": import_lines},
    )
    assert st_imp == 201 and r_imp["imported"] == len(target_lines)

    # Match each imported statement line to its corresponding journalLineId
    for stmt, book_ln in zip(r_imp["statements"], target_lines):
        st_m, r_m = http_req(
            "POST",
            f"/api/commerce/bank/statements/{stmt['id']}/match",
            headers=h,
            body={"tenantSlug": "eemp", "journalLineId": book_ln["journalLineId"]},
        )
        assert st_m == 200 and r_m["matchedJournalLineId"] == book_ln["journalLineId"]

    # Double-matching an already matched statement returns 409
    st_dup, _ = http_req(
        "POST",
        f"/api/commerce/bank/statements/{r_imp['statements'][0]['id']}/match",
        headers=h,
        body={"tenantSlug": "eemp", "journalLineId": target_lines[0]["journalLineId"]},
    )
    assert st_dup == 409

    # Final reconciliation must show 0.00 variance and isReconciled == True
    st_r1, rec1 = http_req("GET", "/api/commerce/bank/reconciliation?tenantSlug=eemp&accountCode=1010", headers=h)
    assert st_r1 == 200 and rec1["varianceUsd"] == 0.0 and rec1["isReconciled"] is True


def test_ias21_fx_rates_realized_and_unrealized(p3_env):
    """IAS 21: No silent FX fallback (400 if missing); realized FX gain (4090) & loss (5090); unrealized preview."""
    h = p3_env["admin_headers"]

    # 1. Issuing SAR invoice without stored rate or fxRateToUsd MUST fail with 400 (no silent static fallback!)
    st_no_fx, _ = http_req(
        "POST",
        "/api/commerce/invoices",
        headers=h,
        body={
            "tenantSlug": "eemp",
            "companyName": "Riyadh Client",
            "currency": "SAR",
            "issuedDate": "2026-12-01",
            "taxRatePercent": 0,
            "lineItems": [{"description": "GCC Campaign", "qty": 1, "unitPriceUsd": "1000.00"}],
        },
    )
    assert st_no_fx == 400

    # 2. Store SAR rate R1 = 0.250000 USD/SAR on 2026-12-01, then issue $1,000 USD (= 4,000 SAR) invoice
    st_fx1, _ = http_req(
        "POST",
        "/api/commerce/fx/rates",
        headers=h,
        body={"tenantSlug": "eemp", "currency": "SAR", "rateToUsd": "0.250000", "effectiveDate": "2026-12-01"},
    )
    assert st_fx1 == 201

    st_inv, r_inv = http_req(
        "POST",
        "/api/commerce/invoices",
        headers=h,
        body={
            "tenantSlug": "eemp",
            "companyName": "Riyadh FX Gain Co",
            "currency": "SAR",
            "issuedDate": "2026-12-01",
            "taxRatePercent": 0,
            "lineItems": [{"description": "GCC Retainer", "qty": 1, "unitPriceUsd": "1000.00"}],
        },
    )
    assert st_inv == 201 and r_inv["invoice"]["fxRateToUsd"] == 0.25 and r_inv["invoice"]["originalTotal"] == 4000.0
    inv_gain_id = r_inv["invoice"]["id"]

    # 3. Store closing rate R2 = 0.260000 USD/SAR on 2026-12-15 -> unrealized FX gain = (4000 * 0.26) - 1000 = +$40.00
    st_fx2, _ = http_req(
        "POST",
        "/api/commerce/fx/rates",
        headers=h,
        body={"tenantSlug": "eemp", "currency": "SAR", "rateToUsd": "0.260000", "effectiveDate": "2026-12-15"},
    )
    assert st_fx2 == 201

    st_unr, unr = http_req("GET", "/api/commerce/fx/unrealized?tenantSlug=eemp&asOfDate=2026-12-15", headers=h)
    assert st_unr == 200 and unr["standard"] == "IAS 21" and unr["totalUnrealizedFxDiffUsd"] == 40.0

    # 4. Settle at 0.260000 -> realizes +$40.00 FX Gain into 4090 (DR 1010 $1040 / CR 1100 $1000 + CR 4090 $40)
    st_set, r_set = http_req(
        "POST",
        f"/api/commerce/invoices/{inv_gain_id}/record-payment",
        headers=h,
        body={"tenantSlug": "eemp", "amountUsd": "1000.00", "date": "2026-12-15"},
    )
    assert st_set == 200 and r_set["cashReceivedUsd"] == 1040.0 and r_set["realizedFxDiffUsd"] == 40.0

    # 5. Also verify realized FX Loss into 5090 (EUR booked at 1.10, settled at 1.05 -> -$50.00 loss on 1000 EUR = $1100 booked vs $1050 cash)
    st_inv2, r_inv2 = http_req(
        "POST",
        "/api/commerce/invoices",
        headers=h,
        body={
            "tenantSlug": "eemp",
            "companyName": "Berlin FX Loss Co",
            "currency": "EUR",
            "fxRateToUsd": "1.100000",
            "issuedDate": "2026-12-10",
            "taxRatePercent": 0,
            "lineItems": [{"description": "EU Brand Pack", "qty": 1, "unitPriceUsd": "1100.00"}],
        },
    )
    assert st_inv2 == 201
    st_set2, r_set2 = http_req(
        "POST",
        f"/api/commerce/invoices/{r_inv2['invoice']['id']}/record-payment",
        headers=h,
        body={"tenantSlug": "eemp", "amountUsd": "1100.00", "date": "2026-12-16", "settlementFxRateToUsd": "1.050000"},
    )
    assert st_set2 == 200 and r_set2["cashReceivedUsd"] == 1050.0 and r_set2["realizedFxDiffUsd"] == -50.0

    _, tb = http_req("GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=h)
    assert tb["isBalanced"] is True
    by_code = {r["code"]: r["balanceUsd"] for r in tb["rows"]}
    assert by_code["4090"] == 40.0
    assert by_code["5090"] == 50.0


def test_phase3_tenant_and_portal_isolation(p3_env):
    """Strict 401/403 isolation across all Phase 3 endpoints (unauth, auslob cross-tenant, portal client)."""
    adm_tok = p3_env["admin_token"]
    portal_tok = p3_env["portal_token"]

    checks = (
        ("GET", "/api/commerce/reports/cash-flow?tenantSlug={t}", None),
        ("GET", "/api/commerce/reports/export?tenantSlug={t}&report=cash_flow&format=json", None),
        ("GET", "/api/commerce/ap/aging?tenantSlug={t}", None),
        ("POST", "/api/commerce/ap/bills", {"tenantSlug": "{t}", "vendor": "V", "totalUsd": 10}),
        ("GET", "/api/commerce/bank/reconciliation?tenantSlug={t}&accountCode=1010", None),
        ("POST", "/api/commerce/bank/statements", {"tenantSlug": "{t}", "accountCode": "1010", "description": "X", "amountUsd": 10}),
        ("GET", "/api/commerce/fx/rates?tenantSlug={t}", None),
        ("POST", "/api/commerce/fx/rates", {"tenantSlug": "{t}", "currency": "SAR", "rateToUsd": "0.266"}),
        ("GET", "/api/commerce/fx/unrealized?tenantSlug={t}", None),
    )

    for method, tmpl, body_tmpl in checks:
        path_e = tmpl.format(t="eemp")
        body_e = {k: (v.format(t="eemp") if isinstance(v, str) else v) for k, v in body_tmpl.items()} if body_tmpl else None
        st_u, _ = http_req(method, path_e, headers={"X-Tenant-Slug": "eemp"}, body=body_e)
        assert st_u == 401, f"Unauth {method} {path_e} got {st_u}"

        if portal_tok:
            st_p, _ = http_req(
                method,
                path_e,
                headers={"Authorization": f"Bearer {portal_tok}", "X-Tenant-Slug": "eemp", "X-Tenant-Auth-Slug": "eemp"},
                body=body_e,
            )
            assert st_p == 403, f"Portal {method} {path_e} got {st_p}"

        path_a = tmpl.format(t="auslob")
        body_a = {k: (v.format(t="auslob") if isinstance(v, str) else v) for k, v in body_tmpl.items()} if body_tmpl else None
        st_xt, _ = http_req(
            method,
            path_a,
            headers={"Authorization": f"Bearer {adm_tok}", "X-Tenant-Slug": "auslob", "X-Requested-With": "XMLHttpRequest"},
            body=body_a,
        )
        assert st_xt == 403, f"Cross-tenant auslob {method} {path_a} got {st_xt}"
