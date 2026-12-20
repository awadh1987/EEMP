# 11 — Recommended Implementation Roadmap

**Audit Date:** 2026-12-20  
**Scope:** Dependency-ordered remediation roadmap mapping `DEF-01` through `DEF-11` from the current `26.1 / 100` MVP baseline to a production-grade SaaS/agency accounting engine.

---

## Phase 0 — Immediate Safe Baseline (`DONE`)
- **Status:** Already live and verified (Step 4).
- **Scope:** Keep **Option B** explicit opening-balance status banner in [AccountingSystemHub.tsx](file:///srv/eemp/app/src/components/AccountingSystemHub.tsx#L507-L521) (`13` seeded COA rows, `0.00` opening balances) and preserve strict physical DB-per-tenant isolation + `401`/`403` guards.
- **Guardrail:** Do **not** auto-aggregate `client_payments` or `subscription_payments` into the GL until Phase 1 idempotency, locking, and normalized lines are in place.

---

## Phase 1 — Data Integrity & Ledger Core (`P0 Blockers`)
*Resolves: `DEF-01`, `DEF-02`, `DEF-03`, `DEF-04`, `DEF-09`, Testing P0*

| # | Work Item | Defects Addressed | Key Technical Deliverables |
| :---: | :--- | :---: | :--- |
| 1.1 | **`Decimal` Monetary Precision** | `DEF-01` | Replace all `float(...)` / `round(..., 2)` math in `eemp_api.py:3213-3471` with `decimal.Decimal` (`ROUND_HALF_UP`, `Decimal("0.01")`) and exact `tot_d == tot_c`. |
| 1.2 | **Normalized `accounting_journal_lines` + DB Triggers** | `DEF-02` | Create `eemp.accounting_journal_lines (id, journal_entry_id FK, tenant_slug, account_code FK, debit_usd NUMERIC(14,2), credit_usd NUMERIC(14,2), client_id)` + deferred `SUM(debit) = SUM(credit)` check trigger + immutability trigger on posted entries; backfill any existing JSONB rows. |
| 1.3 | **Server-Side SQL Financial Statements** | `DEF-03` | Add `GET /api/commerce/reports/trial-balance`, `/pnl`, and `/balance-sheet` (accepting `fromDate`/`toDate`) aggregating directly in SQL over `accounting_journal_lines` — removing the `LIMIT 300` calculation cliff. Add pagination to ledger/invoice lists. |
| 1.4 | **Idempotency & Concurrency Locks** | `DEF-04` | Add `Idempotency-Key` support (`UNIQUE (tenant_slug, idempotency_key)`) across all 4 write routes and `SELECT ... FOR UPDATE` on `commerce_record_invoice_payment` (`L3317`). |
| 1.5 | **Sequential Document Numbering** | `DEF-09` | Replace random hex suffixes (`INV/JE/EXP-YYYYMM-XXXX`) with per-tenant atomic counter table + `UNIQUE (tenant_slug, invoice_number)` / `UNIQUE (tenant_slug, entry_number)`. |
| 1.6 | **P0 Automated `pytest` Suite** | Testing P0 | Add `tests/test_accounting_core.py` covering `Decimal` math, DB balance triggers, concurrent `record-payment`, idempotency replay, `> 350` JE SQL Trial Balance, and `eemp`/`auslob`/portal `401`/`403` isolation. |

---

## Phase 2 — Governance, Period Closing & Payment-to-GL Sync (`P1`)
*Resolves: `DEF-05`, `DEF-06`, `DEF-07`, `DEF-11`, Option A Integration*

| # | Work Item | Defects Addressed | Key Technical Deliverables |
| :---: | :--- | :---: | :--- |
| 2.1 | **Fiscal Years, Period Locking & Year-End Close** | `DEF-06` | Add `eemp.accounting_fiscal_years` & `eemp.accounting_periods` (`open`/`soft_closed`/`locked`); reject postings into closed periods; add year-end close endpoint sweeping `4xxx`/`5xxx` into `3010` Retained Earnings. |
| 2.2 | **Audit Trail, Reversals & Credit Notes** | `DEF-11`, `HIGH` | Add `created_by`, `approved_by`, `status`, `reversed_entry_id` to accounting tables; log all accounting writes to `eemp.governance_audit_logs`; add `POST /api/commerce/journal-entries/{id}/reverse` and Credit Note issuance. |
| 2.3 | **Granular RBAC & Maker-Checker SoD** | `HIGH` | Introduce accounting permissions (`accounting:view`, `invoice.create`, `journal.post`, `journal.approve`, `period.lock`) + control-account lock blocking manual JEs against `1100` AR and `2100` VAT. |
| 2.4 | **Option A: Payment-to-GL Sync & IFRS 15 Deferral** | `DEF-05`, `DEF-07` | Extract centralized `AccountingPostingEngine`; wire approved `client_payments` to settle `accounting_invoices` idempotently; wire `subscription_payments` into `2200` (`Deferred SaaS Subscription Revenue`) with monthly `DR 2200 / CR 4010` recognition. |

---

## Phase 3 — Full Financial Reporting, AP Sub-Ledger & IAS 21 FX (`P2`)
*Resolves: `DEF-08`, `DEF-10`, Operational Depth*

| # | Work Item | Defects Addressed | Key Technical Deliverables |
| :---: | :--- | :---: | :--- |
| 3.1 | **Cash Flow (IAS 7), Equity Statement & AR Aging** | `HIGH` | Add Cash Flow Statement, Equity Movement report, 0–30/60/90+ AR Aging, Customer Statements, and `client_id` FK linking `accounting_invoices` → `eemp.direct_customers`. |
| 3.2 | **Accounts Payable & Bank Reconciliation** | `DEF-08` | Add `2050` Accounts Payable account, vendor master, supplier bills (accrual basis), AP aging, and CSV/OFX bank statement reconciliation for `1010`/`1020`. |
| 3.3 | **True Multi-Currency (IAS 21) & VAT Return** | `DEF-10` | Add `accounting_fx_rates` table, store transaction currency + locked rate on invoices/JEs, post realized FX gain/loss on settlement, add Input VAT (`1200`) on expenses + VAT Return export, and surface fetch errors in `App.tsx:3370`. |

---

## Target Maturity Progression
| Milestone | Projected Score (/100) | Maturity Band |
| :--- | :---: | :--- |
| Current Baseline (Phase 0) | **26.1** | Weak (`ضعيف`) |
| After Phase 1 (P0 Integrity + SQL Reports + Tests) | **~58** | Limited (`محدود`) |
| After Phase 2 (Periods + Controls + Payment GL + IFRS 15) | **~78** | Advanced (`متقدم`) |
| After Phase 3 (IAS 7 + AP + Bank Rec + IAS 21 FX) | **~90+** | Very Advanced (`متقدم جداً`) |
