"""P0 Accounting Phase 1 Regression & Isolation Test Suite.

Covers DEF-01 through DEF-04 & DEF-09 against live EEMP service (127.0.0.1:8110):
  1. Decimal precision & ROUND_HALF_UP tax/partial-payment math
  2. Normalized accounting_journal_lines FK + deferred DB balance trigger
  3. Sequential UNIQUE tenant-scoped document numbering (INV / EXP / JE)
  4. Idempotency-Key replay across invoices, payments, expenses, and manual JEs
  5. Concurrent record-payment race condition (SELECT ... FOR UPDATE)
  6. Server-side SQL Trial Balance, P&L & Balance Sheet accuracy across > 350 JEs
  7. Strict multi-tenant (eemp vs auslob) & portal-client 401/403 isolation
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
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

# Load /srv/eemp/config/eemp.env once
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
def qa_env():
    """Creates temporary admin + portal sessions and cleans up all test accounting rows on teardown."""
    test_start_ms = int(time.time() * 1000) - 2000
    raw_admin_tok = "eemp_a_" + secrets.token_urlsafe(32)
    raw_refresh_tok = "eemp_r_" + secrets.token_urlsafe(32)
    admin_sess_id = "pytest_p1_" + secrets.token_hex(8)
    portal_hash = None

    with psycopg.connect(_resolve_db_url(), connect_timeout=5) as mconn:
        with mconn.cursor() as cur:
            cur.execute(
                "SELECT id FROM eemp.auth_users WHERE status = 'active' ORDER BY created_at ASC LIMIT 1;"
            )
            admin_uid = cur.fetchone()[0]
            exp = datetime.now(timezone.utc) + timedelta(minutes=20)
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

    with eemp_api.connect_tenant_db("eemp") as conn:
        eemp_api._ensure_commerce_accounting_schema(conn, "eemp")
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM eemp.portal_users WHERE status = 'active' LIMIT 1;")
            pu = cur.fetchone()
            portal_tok = ""
            if pu:
                portal_tok = eemp_api._create_portal_session(conn, pu[0], "eemp")
                portal_hash = hashlib.sha256(portal_tok.encode("utf-8")).hexdigest()
        conn.commit()

    auth_headers = {
        "Authorization": f"Bearer {raw_admin_tok}",
        "X-Tenant-Slug": "eemp",
        "X-Requested-With": "XMLHttpRequest",
    }
    try:
        yield {
            "admin_token": raw_admin_tok,
            "portal_token": portal_tok,
            "auth_headers": auth_headers,
            "test_start_ms": test_start_ms,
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
                # Reset doc sequences if no real accounting rows remain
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


def test_decimal_precision_and_sequential_numbering(qa_env):
    """DEF-01 & DEF-09: Exact Decimal rounding (ROUND_HALF_UP) + sequential UNIQUE doc numbers."""
    h = qa_env["auth_headers"]
    st1, r1 = http_req(
        "POST",
        "/api/commerce/invoices",
        headers={**h, "Idempotency-Key": f"pytest-dec-1-{secrets.token_hex(4)}"},
        body={
            "tenantSlug": "eemp",
            "companyName": "Pytest Decimal Co",
            "taxRatePercent": 15,
            "lineItems": [
                {"description": "Item A", "qty": 3, "unitPriceUsd": "33.33"},
                {"description": "Item B", "qty": 1, "unitPriceUsd": "0.02"},
            ],
        },
    )
    assert st1 == 201 and r1["ok"] is True
    inv1 = r1["invoice"]
    # 3 * 33.33 + 0.02 = 100.01; 15% tax = 15.0015 -> 15.00; total = 115.01
    assert inv1["subtotalUsd"] == 100.01
    assert inv1["taxAmountUsd"] == 15.00
    assert inv1["totalUsd"] == 115.01
    assert inv1["invoiceNumber"].startswith("INV-")
    seq1 = int(inv1["invoiceNumber"].split("-")[-1])

    st2, r2 = http_req(
        "POST",
        "/api/commerce/invoices",
        headers={**h, "Idempotency-Key": f"pytest-dec-2-{secrets.token_hex(4)}"},
        body={
            "tenantSlug": "eemp",
            "companyName": "Pytest Seq Co",
            "taxRatePercent": 0,
            "lineItems": [{"description": "Design", "qty": 1, "unitPriceUsd": "50.00"}],
        },
    )
    assert st2 == 201
    seq2 = int(r2["invoice"]["invoiceNumber"].split("-")[-1])
    assert seq2 == seq1 + 1


def test_normalized_journal_lines_and_db_balance_trigger(qa_env):
    """DEF-02: Balanced JEs populate normalized accounting_journal_lines; DB trigger blocks unbalanced inserts."""
    h = qa_env["auth_headers"]
    # App-layer rejections
    st_bad, _ = http_req(
        "POST",
        "/api/commerce/journal-entries",
        headers=h,
        body={
            "tenantSlug": "eemp",
            "description": "Unbalanced test",
            "lines": [
                {"accountCode": "1010", "debitUsd": "10.01", "creditUsd": 0},
                {"accountCode": "4020", "debitUsd": 0, "creditUsd": "10.00"},
            ],
        },
    )
    assert st_bad == 400

    st_unk, _ = http_req(
        "POST",
        "/api/commerce/journal-entries",
        headers=h,
        body={
            "tenantSlug": "eemp",
            "description": "Unknown account test",
            "lines": [
                {"accountCode": "9999", "debitUsd": 10, "creditUsd": 0},
                {"accountCode": "4020", "debitUsd": 0, "creditUsd": 10},
            ],
        },
    )
    assert st_unk == 400

    # Valid balanced JE -> verify normalized accounting_journal_lines rows exist
    st_ok, r_ok = http_req(
        "POST",
        "/api/commerce/journal-entries",
        headers=h,
        body={
            "tenantSlug": "eemp",
            "description": "Normalized JE check",
            "lines": [
                {"accountCode": "1010", "debitUsd": "42.55", "creditUsd": 0},
                {"accountCode": "4020", "debitUsd": 0, "creditUsd": "42.55"},
            ],
        },
    )
    assert st_ok == 201
    je_id = r_ok["entry"]["id"]

    with eemp_api.connect_tenant_db("eemp") as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT account_code, debit_usd, credit_usd FROM eemp.accounting_journal_lines WHERE journal_entry_id = %s ORDER BY line_no;",
                (je_id,),
            )
            rows = cur.fetchall()
            assert rows == [("1010", Decimal("42.55"), Decimal("0.00")), ("4020", Decimal("0.00"), Decimal("42.55"))]

        # Direct DB insert of an unbalanced JE must fail at COMMIT due to trg_acc_jl_balanced
        bad_je_id = f"je_bad_{secrets.token_hex(6)}"
        with pytest.raises(psycopg.errors.RaiseException):
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO eemp.accounting_journal_entries
                        (id, tenant_slug, entry_number, date, description, source_type, source_ref, lines, created_at_ms)
                    VALUES (%s, 'eemp', %s, '2026-12-20', 'Direct unbalanced', 'manual', 'BAD', '[]'::jsonb, %s);
                    """,
                    (bad_je_id, f"JE-BAD-{secrets.token_hex(4)}", int(time.time() * 1000)),
                )
                cur.execute(
                    """
                    INSERT INTO eemp.accounting_journal_lines
                        (journal_entry_id, tenant_slug, account_code, account_name, debit_usd, credit_usd, line_no)
                    VALUES (%s, 'eemp', '1010', 'Cash', 50.00, 0.00, 1),
                           (%s, 'eemp', '4020', 'Rev', 0.00, 49.99, 2);
                    """,
                    (bad_je_id, bad_je_id),
                )
            conn.commit()
        conn.rollback()


def test_idempotency_key_replay(qa_env):
    """DEF-04: Replaying same Idempotency-Key returns cached response and inserts only once."""
    h = qa_env["auth_headers"]
    key_exp = f"pytest-idem-exp-{secrets.token_hex(6)}"
    payload = {
        "tenantSlug": "eemp",
        "vendor": "Idem Vendor",
        "category": "ai_compute",
        "amountUsd": "77.25",
        "paymentMethod": "bank_transfer",
    }
    st1, r1 = http_req("POST", "/api/commerce/expenses", headers={**h, "Idempotency-Key": key_exp}, body=payload)
    st2, r2 = http_req("POST", "/api/commerce/expenses", headers={**h, "Idempotency-Key": key_exp}, body=payload)
    assert st1 == 201 and st2 == 201
    assert r1["expense"]["id"] == r2["expense"]["id"]
    assert r1["expense"]["reference"] == r2["expense"]["reference"]

    with eemp_api.connect_tenant_db("eemp") as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) FROM eemp.accounting_expenses WHERE tenant_slug = 'eemp' AND id = %s;",
                (r1["expense"]["id"],),
            )
            assert int(cur.fetchone()[0]) == 1


def test_concurrent_record_payment_for_update(qa_env):
    """DEF-04: Two simultaneous full-payment requests serialize via SELECT ... FOR UPDATE; only 1 settles."""
    h = qa_env["auth_headers"]
    st_i, r_i = http_req(
        "POST",
        "/api/commerce/invoices",
        headers={**h, "Idempotency-Key": f"pytest-conc-inv-{secrets.token_hex(6)}"},
        body={
            "tenantSlug": "eemp",
            "companyName": "Concurrency Corp",
            "taxRatePercent": 0,
            "lineItems": [{"description": "Retainer", "qty": 1, "unitPriceUsd": "500.00"}],
        },
    )
    assert st_i == 201
    inv_id = r_i["invoice"]["id"]

    def _pay(idx: int):
        return http_req(
            "POST",
            f"/api/commerce/invoices/{inv_id}/record-payment",
            headers={**h, "Idempotency-Key": f"pytest-conc-pay-{idx}-{secrets.token_hex(6)}"},
            body={"tenantSlug": "eemp", "amountUsd": "500.00", "paymentMethod": "bank_transfer", "paymentReference": f"RACE-{idx}"},
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(_pay, 1)
        f2 = pool.submit(_pay, 2)
        results = [f1.result(), f2.result()]

    statuses = sorted(s for s, _ in results)
    assert statuses == [200, 400], f"Expected [200, 400] under FOR UPDATE race, got {results}"

    with eemp_api.connect_tenant_db("eemp") as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT paid_usd, total_usd, status FROM eemp.accounting_invoices WHERE tenant_slug = 'eemp' AND id = %s;",
                (inv_id,),
            )
            paid, total, st_str = cur.fetchone()
            assert paid == Decimal("500.00") and total == Decimal("500.00") and st_str == "paid"
            cur.execute(
                "SELECT COUNT(*) FROM eemp.accounting_journal_entries WHERE tenant_slug = 'eemp' AND source_type = 'invoice_payment' AND source_ref = %s;",
                (r_i["invoice"]["invoiceNumber"],),
            )
            assert int(cur.fetchone()[0]) == 1


def test_server_side_sql_reports_over_350_entries(qa_env):
    """DEF-03: Server-side SQL Trial Balance, P&L & Balance Sheet stay exact past the 300-entry snapshot list cap."""
    h = qa_env["auth_headers"]
    # Read baseline server-side totals before inserting 360 entries
    st0, tb0 = http_req("GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=h)
    assert st0 == 200 and tb0["computedOnServer"] is True
    base_dr = Decimal(str(tb0["grandDebits"]))
    base_cnt = int(tb0["entryCount"])

    # Bulk-insert 360 balanced JEs ($10.00 each -> +$3,600.00 debits & credits) directly into normalized tables
    now_ms = int(time.time() * 1000)
    with eemp_api.connect_tenant_db("eemp") as conn:
        for i in range(360):
            je_id = f"je_scale_{i:04d}_{secrets.token_hex(4)}"
            je_num = eemp_api._next_doc_number(conn, "eemp", "JE", datetime.now(timezone.utc))
            eemp_api._insert_journal_entry(
                conn,
                "eemp",
                je_id,
                je_num,
                "2026-12-20",
                f"Scale test JE #{i}",
                "manual",
                je_num,
                [
                    {"accountCode": "1010", "accountName": "Cash", "debitUsd": Decimal("10.00"), "creditUsd": Decimal("0.00")},
                    {"accountCode": "4020", "accountName": "One-Time Rev", "debitUsd": Decimal("0.00"), "creditUsd": Decimal("10.00")},
                ],
                now_ms + i,
            )
        conn.commit()

    expected_dr = base_dr + Decimal("3600.00")

    # 1. Dedicated SQL report endpoints
    st_tb, tb = http_req("GET", "/api/commerce/reports/trial-balance?tenantSlug=eemp", headers=h)
    st_pnl, pnl = http_req("GET", "/api/commerce/reports/pnl?tenantSlug=eemp", headers=h)
    st_bs, bs = http_req("GET", "/api/commerce/reports/balance-sheet?tenantSlug=eemp", headers=h)
    assert st_tb == 200 and tb["isBalanced"] is True
    assert Decimal(str(tb["grandDebits"])) == expected_dr
    assert Decimal(str(tb["grandCredits"])) == expected_dr
    assert int(tb["entryCount"]) == base_cnt + 360

    assert st_pnl == 200 and pnl["totalRevenueUsd"] >= 3600.0
    assert st_bs == 200 and bs["isBalanced"] is True
    assert bs["totalAssetsUsd"] == bs["liabilitiesAndEquityUsd"]

    # 2. Snapshot endpoint still returns capped 300 detail JEs, but its embedded server trialBalance covers ALL 360+ entries!
    st_s, snap = http_req("GET", "/api/commerce/snapshot?tenantSlug=eemp", headers=h)
    assert st_s == 200
    assert len(snap["journalEntries"]) == 300
    assert Decimal(str(snap["trialBalance"]["grandDebits"])) == expected_dr
    assert snap["trialBalance"]["isBalanced"] is True
    assert snap["balanceSheet"]["isBalanced"] is True


def test_multi_tenant_and_portal_isolation(qa_env):
    """Strict tenant isolation: unauth=401, cross-tenant auslob=403, portal client=403."""
    admin_tok = qa_env["admin_token"]
    portal_tok = qa_env["portal_token"]

    for path in (
        "/api/commerce/snapshot?tenantSlug=eemp",
        "/api/commerce/reports/trial-balance?tenantSlug=eemp",
        "/api/commerce/reports/pnl?tenantSlug=eemp",
        "/api/commerce/reports/balance-sheet?tenantSlug=eemp",
    ):
        st_u, _ = http_req("GET", path, headers={"X-Tenant-Slug": "eemp"})
        assert st_u == 401, f"Unauth GET {path} expected 401, got {st_u}"

        if portal_tok:
            st_p, _ = http_req(
                "GET",
                path,
                headers={"Authorization": f"Bearer {portal_tok}", "X-Tenant-Slug": "eemp", "X-Tenant-Auth-Slug": "eemp"},
            )
            assert st_p == 403, f"Portal GET {path} expected 403, got {st_p}"

    for path in (
        "/api/commerce/snapshot?tenantSlug=auslob",
        "/api/commerce/reports/trial-balance?tenantSlug=auslob",
        "/api/commerce/reports/pnl?tenantSlug=auslob",
        "/api/commerce/reports/balance-sheet?tenantSlug=auslob",
    ):
        st_xt, _ = http_req(
            "GET",
            path,
            headers={"Authorization": f"Bearer {admin_tok}", "X-Tenant-Slug": "auslob"},
        )
        assert st_xt == 403, f"Cross-tenant GET {path} expected 403, got {st_xt}"
