# 04 — Missing Features Report

**Audit Date:** 2026-12-20  
**Scope:** All accounting, control, reporting, and technical capabilities absent from `/srv/eemp/app` and PostgreSQL (`eemp_db` / `eemp_tenant_*`), prioritized by severity.

---

## 1. `CRITICAL` Missing Capabilities (Block Statutory / Production Accounting Use)

### 1.1 Normalized `accounting_journal_lines` Table & DB-Level Balance Constraints
- **Current State:** Journal lines are embedded inside `eemp.accounting_journal_entries.lines` (`JSONB`, `eemp_api.py:3025`). Balance validation happens only in Python using `float` (`L3454`).
- **Missing:** Normalized `eemp.accounting_journal_lines (id, journal_entry_id FK, tenant_slug, account_code FK, debit_usd NUMERIC(14,2), credit_usd NUMERIC(14,2), currency, fx_rate, client_id)` plus a deferred constraint trigger verifying `SUM(debit) = SUM(credit)` per JE and disallowing updates/deletes on posted entries.
- **Impact:** Without DB-enforced relational integrity, broken code, direct SQL scripts, or float rounding can introduce orphaned account codes or unbalanced ledger entries.

### 1.2 Server-Side SQL Aggregation for Financial Statements (Eliminating `LIMIT 300`)
- **Current State:** `_load_commerce_snapshot` (`eemp_api.py:3150`) returns at most `300` journal entries, and `AccountingSystemHub.tsx:96-119` aggregates Trial Balance and P&L in the browser from that slice.
- **Missing:** Dedicated server-side SQL aggregation endpoints (`GET /api/commerce/reports/trial-balance`, `.../pnl`, `.../balance-sheet`) computing exact `SUM(debit_usd)` / `SUM(credit_usd)` across all posted entries in PostgreSQL with optional `fromDate`/`toDate` filters.
- **Impact:** Any tenant exceeding 300 journal entries (~75–100 invoices + payments + expenses) will see **silently corrupted Trial Balance and P&L totals**.

### 1.3 Idempotency Keys & Row-Level Concurrency Locking (`SELECT ... FOR UPDATE`)
- **Current State:** `POST /api/commerce/invoices`, `record-payment`, `expenses`, and `journal-entries` lack `Idempotency-Key` support, and `record-payment` (`eemp_api.py:3317`) reads `paid_usd` without locking the invoice row.
- **Missing:** Unique `(tenant_slug, idempotency_key)` column/table for all accounting writes, `SELECT ... FOR UPDATE` on invoice settlement, and `UNIQUE (tenant_slug, invoice_number)` / `UNIQUE (tenant_slug, entry_number)`.
- **Impact:** Double-clicks, client retries, or concurrent payment recordings can duplicate invoices, double-settle receipts, and overstate Cash (`1010`/`1020`) while driving AR (`1100`) negative.

### 1.4 Fiscal Years, Accounting Periods & Period Locking / Closing
- **Current State:** Zero period tables or date-lock checks exist in `eemp_api.py`.
- **Missing:** `eemp.accounting_fiscal_years` and `eemp.accounting_periods (status: open | soft_closed | locked)`, posting-date lock validation on all JE writes, month-end accrual workflow, and year-end closing entry generator sweeping Revenue (`4xxx`) & Expense (`5xxx`) into Retained Earnings (`3010`).
- **Impact:** Prior periods remain permanently mutable; financial reports already shared with clients, auditors, or tax authorities can silently change after the fact.

### 1.5 Payment-to-GL Integration (`client_payments` & `subscription_payments`)
- **Current State:** `eemp.client_payments` (`L6015-6165`) and `eemp.subscription_payments` (`L5718-5955`) operate completely separately from `eemp.accounting_invoices` and `eemp.accounting_journal_entries`.
- **Missing:** Unified, idempotent posting service linking approved `client_payments` and `subscription_payments` to `accounting_invoices` and balanced GL journal entries (including Deferred Revenue `2300` for annual/multi-month SaaS plans under IFRS 15).
- **Impact:** Client and subscription cash inflows recorded in portal/billing flows never appear in the General Ledger, Trial Balance, or P&L.

### 1.6 Automated Accounting Test Suite
- **Current State:** `0` unit, integration, concurrency, idempotency, or isolation tests exist in `/srv/eemp/app`.
- **Missing:** Automated `pytest` suite testing `Decimal` rounding, balanced/unbalanced JEs, partial/over-payment guards, concurrent `record-payment` races, idempotency retries, period lock rejections, cross-tenant `401`/`403` isolation, and Trial Balance equality.
- **Impact:** Any future edit to `eemp_api.py` can silently introduce financial math or isolation regressions.

---

## 2. `HIGH` Missing Capabilities (Core Professional Accounting Requirements)

1. **Core Financial Statements (IAS 1 & IAS 7):** Missing **Balance Sheet** (Assets = Liabilities + Equity), **Cash Flow Statement** (Operating / Investing / Financing), and **Statement of Changes in Equity**, plus comparative period columns and PDF statement generation.
2. **Journal Reversals, Credit/Debit Notes & Void Controls:** Posted invoices, expenses, and journal entries cannot be reversed or credited. Correcting a mistaken invoice currently forces an unlinked manual JE with no `reversed_entry_id` or `credit_note` reference.
3. **Approval Workflow, Granular RBAC & Segregation of Duties (SoD):** No `draft → submitted → approved → posted` lifecycle, no role separation between `Bookkeeper/Creator` and `Controller/Approver`, no posting limits, and no `created_by` / `approved_by` columns on `accounting_journal_entries`.
4. **Accounts Payable (AP) Sub-Ledger:** Account `2100` (Accounts Payable) is seeded but unused. Missing vendor master, supplier bills (accrual basis), AP aging, supplier statements, and payment scheduling.
5. **Bank Account Management & Bank Reconciliation:** Missing bank account registry, inter-account transfers, bank statement CSV/OFX import, automatic/manual transaction matching, and reconciliation sign-off.
6. **True Multi-Currency Accounting (IAS 21):** Current currency selector (`USD`/`SAR`/`AED`/`YER`) is a static frontend display multiplier (`landingDefaults.ts:200`). Missing historical FX rates table, transaction-currency storage, locked transaction-date FX rates, and realized/unrealized exchange gain/loss postings.
7. **Complete VAT & Tax Management:** Missing input VAT (purchase tax on expenses), withholding tax (WHT), tax exemptions, effective-date tax rate schedules, and periodic VAT return / reconciliation reports.
8. **Deferred Revenue / IFRS 15 Subscription Schedule:** Annual or multi-month SaaS subscriptions and agency retainers recognize 100% of revenue on invoice date instead of amortizing from a Deferred Revenue liability account over the service period.

---

## 3. `MEDIUM` Missing Capabilities (Operational & Management Depth)

- **AR Aging & Customer Statements:** No 0–30 / 31–60 / 61–90 / 90+ days overdue aging schedule, customer statement PDF/email export, or FK linking `accounting_invoices` to `eemp.direct_customers`.
- **Chart of Accounts Management & Control Account Locks:** No UI/API to add/archive accounts, build parent-child account trees, or block direct manual JEs against control accounts (`1100`, `2100`, `2200`).
- **Recurring, Reversing & Accrual Journal Templates:** No scheduled monthly rent/retainer/accrual JE templates.
- **Analytical Dimensions (Client / Project / Cost Center P&L):** Journal lines cannot be tagged with `client_id`, `campaign_id`, or `cost_center_id`, preventing per-client profitability analysis.
- **Budgeting & Variance Analysis:** No annual/monthly expense or revenue budgets and no Actual-vs-Budget variance alerts.
- **Document Drill-Down & Search/Pagination:** Ledger and invoices views lack server-side search, date-range filtering, pagination, and click-through drill-down from Trial Balance rows → Account Ledger → Source Document.

---

## 4. `LOW` / Explicitly `NOT APPLICABLE` Capabilities

| Capability | Classification | Rationale |
| :--- | :---: | :--- |
| Fixed Assets Register & Depreciation (IAS 16) | `NOT APPLICABLE` (Optional) | Digital marketing SaaS/agency platform; only needed if an agency opts to track office hardware inside EEMP. |
| Inventory, Warehousing & COGS (IAS 2) | `NOT APPLICABLE` | Pure services & SaaS platform; no physical stock or warehouse operations. |
| Manufacturing Costing & Point of Sale (POS) | `NOT APPLICABLE` | Outside EEMP's business model. |
| Multi-Company Consolidation & Intercompany Eliminations | `NOT APPLICABLE` | EEMP isolates independent customer SaaS tenants (`eemp` vs. `auslob`) rather than consolidating subsidiary entities of one corporate group. |
| Payroll & HR Benefits (IAS 19) | `NOT APPLICABLE` | Out of scope for EEMP marketing/agency workspace (contractors tracked as expenses). |
