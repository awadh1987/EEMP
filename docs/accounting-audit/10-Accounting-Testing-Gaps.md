# 10 — Accounting Testing Gaps

**Audit Date:** 2026-12-20  
**Scope:** Audit of existing automated tests vs. required financial, concurrency, security, and regression test coverage in `/srv/eemp/app`.

---

## 1. Current Baseline: `0` Automated Accounting Tests

Repository scan of `/srv/eemp/app` (`find /srv/eemp/app -maxdepth 3 -name "*test*" -o -name "*spec*"`) confirmed **zero** automated unit, integration, API, database, or frontend component tests covering EEMP's accounting endpoints or UI. The only verification performed to date was the manual/ad-hoc Step 4 QA script (not persisted in CI or the test suite).

---

## 2. Testing Coverage Gap Matrix

| Test Category | Existing Tests | Status | Risk of Absence |
| :--- | :---: | :---: | :--- |
| **Unit Tests (`Decimal` math, tax, rounding)** | `0` | `MISSING` (`CRITICAL`) | Penny rounding drift (`DEF-01`) goes undetected across multi-line invoices and partial payments. |
| **Journal Balancing & DB Constraint Tests** | `0` | `MISSING` (`CRITICAL`) | Unbalanced lines or unknown account codes could slip in if app-layer validation regresses. |
| **Concurrency & Race Condition Tests (`FOR UPDATE`)** | `0` | `MISSING` (`CRITICAL`) | Concurrent `record-payment` calls can double-settle an invoice (`DEF-04`). |
| **Idempotency Retry Tests (`Idempotency-Key`)** | `0` | `MISSING` (`CRITICAL`) | Network retries duplicate invoices, expenses, and manual JEs. |
| **Scale / Truncation Tests (`> 300` JEs)** | `0` | `MISSING` (`CRITICAL`) | `LIMIT 300` snapshot truncation (`DEF-03`) silently corrupts Trial Balance & P&L. |
| **Multi-Tenant & Portal Isolation Tests** | `0` (ad-hoc only) | `MISSING` (`CRITICAL`) | Future auth refactors could leak `auslob` or allow portal clients into `/api/commerce/*`. |
| **Period Locking & Closing Tests** | `0` | `MISSING` (`HIGH`) | Once `accounting_periods` is added, regressions could allow backdated writes to locked periods. |
| **RBAC / Segregation of Duties Tests** | `0` | `MISSING` (`HIGH`) | Unverified role boundaries for posting, approval, reversal, and period lock actions. |
| **Payment-to-GL Integration Tests** | `0` | `MISSING` (`HIGH`) | `client_payments` / `subscription_payments` GL postings could double-count revenue (`DEF-05`). |
| **Multi-Currency / FX Revaluation Tests** | `0` | `MISSING` (`MEDIUM`) | Realized/unrealized IAS 21 FX gain/loss regressions. |
| **Frontend Component & E2E Tests (`AccountingSystemHub.tsx`)** | `0` | `MISSING` (`MEDIUM`) | Broken form submission, CSRF header omission, or currency/RTL rendering regressions. |

---

## 3. Prioritized Test Suite Blueprint (Pre-Production Gate)

### P0 — Mandatory Before Statutory / Live Accounting Use (`pytest`)
1. `test_decimal_invoice_tax_and_rounding`: Verify multi-line invoice subtotals, VAT (`15%`, `5%`, `0%`), and partial payments compute exact `Decimal("0.01")` totals with zero floating-point drift.
2. `test_journal_balance_and_fk_enforcement`: Assert balanced JEs commit, unbalanced JEs return `400`, invalid `accountCode` returns `400`, and DB rejects direct unbalanced/orphaned inserts once normalized `accounting_journal_lines` exists.
3. `test_concurrent_record_payment_no_double_post`: Spawn 2 concurrent `POST /api/commerce/invoices/{id}/record-payment` requests for full amount; assert exactly 1 settles (`200`), the second fails (`400` already paid) or returns idempotent replay, and AR (`1100`) ends at `0.00` (never negative).
4. `test_idempotency_key_replay`: Repeat identical `POST /api/commerce/invoices`, `expenses`, and `journal-entries` with the same `Idempotency-Key`; assert single DB row and identical response.
5. `test_trial_balance_over_500_entries`: Seed `> 350` JEs and verify server-side SQL Trial Balance & P&L match exact cumulative totals (`SUM(debit) == SUM(credit)`).
6. `test_accounting_tenant_and_portal_isolation`: Assert unauth → `401`, cross-tenant `eemp` → `auslob` → `403`, and portal client token → `403` across all `/api/commerce/*` endpoints.

### P1 — Controls, Closing & Integration (`pytest`)
7. `test_period_lock_rejects_backdated_posting`: Lock prior month and assert invoice/expense/JE dated inside locked period returns `409`/`403`.
8. `test_year_end_closing_rolls_to_3010`: Verify P&L closes cleanly into `3010` Retained Earnings and post-closing Trial Balance remains balanced.
9. `test_journal_reversal_and_audit_log`: Verify reversal creates negated JE linked via `reversed_entry_id`, original JE remains immutable, and `governance_audit_logs` records `actor_email`.
10. `test_client_and_subscription_payment_gl_sync`: Verify approving `client_payments` / `subscription_payments` posts exactly one idempotent JE without duplicating manual invoice payments.

### P2 — Frontend & Multi-Currency (`vitest` / Playwright)
11. `AccountingSystemHub.test.tsx`: Verify opening-balance banner (`0` rows), Trial Balance rendering, RTL Arabic labels, and non-silent error banner when `/api/commerce/snapshot` fails.
12. `test_fx_settlement_realized_gain_loss`: Verify invoice issued in `SAR` at FX `R1` and settled at FX `R2` posts exact realized FX gain/loss.
