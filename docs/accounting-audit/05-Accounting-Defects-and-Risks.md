# 05 — Accounting Defects and Risks

**Audit Date:** 2026-12-20  
**Scope:** Verified accounting, data-integrity, concurrency, and architectural defects across `/srv/eemp/app/eemp_api.py`, `/srv/eemp/app/src/components/AccountingSystemHub.tsx`, `/srv/eemp/app/src/App.tsx`, and PostgreSQL (`eemp_db`, `eemp_tenant_eemp`, `eemp_tenant_auslob`).

---

## 1. Defect Summary by Severity

| Severity | Count | Defect IDs |
| :---: | :---: | :--- |
| **CRITICAL** | 6 | `DEF-01`, `DEF-02`, `DEF-03`, `DEF-04`, `DEF-05`, `DEF-06` |
| **HIGH** | 3 | `DEF-07`, `DEF-08`, `DEF-09` |
| **MEDIUM** | 2 | `DEF-10`, `DEF-11` |

---

## 2. Detailed Defect & Risk Register

### `DEF-01` — Binary `float` Arithmetic on Monetary Values (`CRITICAL`)
- **Evidence:** `eemp_api.py:3233-3238` (`commerce_create_invoice`), `L3302,3326-3328` (`commerce_record_invoice_payment`), `L3372` (`commerce_create_expense`), `L3447-3454` (`commerce_create_journal_entry`), and `AccountingSystemHub.tsx:33` (`round2`).
- **Defect:** Although `eemp.accounting_invoices` and `eemp.accounting_expenses` store `NUMERIC(12,2)` (`eemp_api.py:2981-3007`), all Python handlers cast inputs and DB rows through IEEE-754 `float(...)` + `round(..., 2)` before persisting and balancing (`abs(tot_d - tot_c) >= 0.01`).
- **Risk:** Floating-point drift across multi-line invoices, partial payments, and VAT calculations can produce penny mismatches (`0.01` leaks) that silently pass the `< 0.01` tolerance check.
- **Remediation:** Standardize all backend calculations on `decimal.Decimal` (`ROUND_HALF_UP`, `Decimal("0.01")`) and exact `tot_d == tot_c` equality.

### `DEF-02` — Unnormalized `JSONB` Journal Lines Without FK or DB Balance Constraints (`CRITICAL`)
- **Evidence:** `eemp_api.py:3017-3028` (`eemp.accounting_journal_entries`).
- **Defect:** Debit/credit lines are stored as an opaque `JSONB` array (`lines JSONB NOT NULL DEFAULT '[]'::jsonb`) rather than a relational `accounting_journal_lines` table. There is no foreign key referencing `eemp.accounting_accounts(tenant_slug, code)`, no `CHECK (debit >= 0 AND credit >= 0)` constraint, no DB-level balance enforcement, and no trigger preventing `UPDATE`/`DELETE` on posted JEs.
- **Risk:** Any buggy migration, manual SQL fix, or future route can insert non-existent account codes or unbalanced entries without PostgreSQL rejecting the transaction.
- **Remediation:** Introduce normalized `eemp.accounting_journal_lines` with composite FK `(tenant_slug, account_code)`, `NUMERIC(14,2)` amounts, deferred `SUM(debit) = SUM(credit)` constraint trigger, and immutability trigger on posted entries.

### `DEF-03` — Silent `LIMIT 300` Snapshot Truncation Corrupts Trial Balance & P&L (`CRITICAL`)
- **Evidence:** `eemp_api.py:3084` (`LIMIT 200` invoices), `L3123` (`LIMIT 200` expenses), `L3150` (`LIMIT 300` journal entries) combined with `AccountingSystemHub.tsx:101-149` (client-side `trialBalance`, `saasRevenueUsd`, `oneTimeRevenueUsd`, `netProfitUsd`, `receivablesUsd`, `vatPayableUsd`).
- **Defect:** Financial statements and KPI cards are computed in browser memory solely from the latest 300 journal entries returned by `GET /api/commerce/snapshot`.
- **Risk:** Once a tenant exceeds 300 JEs (~75–100 invoice+payment+expense cycles), older entries drop off the query window and **all displayed balances (Cash, AR, VAT, Revenue, Net Profit, Trial Balance) silently become wrong**.
- **Remediation:** Move Trial Balance, P&L, and Balance Sheet aggregation to server-side SQL (`GROUP BY account_code` over normalized `accounting_journal_lines`) with pagination for detail tables.

### `DEF-04` — Missing `Idempotency-Key` & Missing `SELECT ... FOR UPDATE` Locking (`CRITICAL`)
- **Evidence:** `eemp_api.py:3213` (invoices), `L3297-3338` (`commerce_record_invoice_payment`), `L3366` (expenses), `L3424` (manual JEs).
- **Defect:** None of the 4 write routes accept or enforce an `Idempotency-Key`. In `commerce_record_invoice_payment` (`L3317-3322`), `SELECT ... FROM eemp.accounting_invoices` omits `FOR UPDATE` before computing `new_paid` and `applied`.
- **Risk:** Network retries, double-clicks, or two concurrent operators settling the same invoice can both read `paid_usd = 0`, commit duplicate payment JEs (`DR 1010 / CR 1100`), overstate Cash, and drive Accounts Receivable negative.
- **Remediation:** Add `SELECT ... FOR UPDATE` on invoice settlement and enforce a unique `(tenant_slug, idempotency_key)` constraint across all accounting write endpoints.

### `DEF-05` — Disconnected Payment Sub-Systems (`client_payments` & `subscription_payments`) (`CRITICAL`)
- **Evidence:** `eemp_api.py:5823,5932` (`eemp.subscription_payments` in `eemp_db`) and `L6014-6165` (`eemp.client_payments` in tenant DBs).
- **Defect:** Approving a client payment or SaaS subscription payment updates only `client_payments` or `subscription_payments` — it never creates/settles an `accounting_invoices` row and never posts a journal entry in `accounting_journal_entries`.
- **Risk:** Real cash collected through tenant billing or client portal workflows is completely invisible in the General Ledger, Trial Balance, and P&L, or risks manual double-entry duplication.
- **Remediation:** After `DEF-01`–`DEF-04` and `DEF-06` are resolved, wire payment approvals to an idempotent GL posting service (and link `client_payments` to `accounting_invoices`).

### `DEF-06` — Absence of Fiscal Periods & Period Locking (`CRITICAL`)
- **Evidence:** No `accounting_fiscal_years` or `accounting_periods` table exists anywhere in `eemp_api.py`.
- **Defect:** Every accounting write accepts posting without checking whether the transaction date belongs to an open period; no month-end/year-end closing process exists.
- **Risk:** Historical reports already issued to management, clients, or tax authorities can be silently altered by backdated entries, and P&L balances never roll into `3010` Retained Earnings.
- **Remediation:** Add `accounting_periods` with `open`/`soft_closed`/`locked` states enforced inside the GL posting service and an automated year-end closing routine.

### `DEF-07` — Seeded `2200` Deferred Revenue Account Is Bypassed (`HIGH`)
- **Evidence:** `eemp_api.py:2858` seeds `2200 — Deferred SaaS Subscription Revenue`, yet `commerce_create_invoice` (`L3250,3258`) posts all `engagementModel === 'saas'` invoices directly to `4010` (`SaaS Recurring Subscription Revenue`) on issue date.
- **Risk:** Multi-month or annual SaaS subscriptions overstate current-period revenue in violation of IFRS 15.

### `DEF-08` — No Accounts Payable Account or Sub-Ledger (`HIGH`)
- **Evidence:** `DEFAULT_CHART_OF_ACCOUNTS` (`eemp_api.py:2853-2867`) contains `2100` (VAT Payable) and `2200` (Deferred Revenue) but **no Accounts Payable liability account**. `commerce_create_expense` (`L3389-3392`) immediately credits Cash (`1010`/`1020`).
- **Risk:** Unpaid supplier bills and contractor obligations cannot be accrued on the balance sheet, distorting working capital and liabilities.

### `DEF-09` — Non-Sequential Random Document Numbers Without `UNIQUE` Constraints (`HIGH`)
- **Evidence:** `eemp_api.py:3247` (`INV-YYYYMM-XXXX`), `L3249,3343,3387,3437` (`JE-YYYYMM-XXXX`), `L3386` (`EXP-YYYYMM-XXXX`) use 4 random hex characters (`uuid4().hex[:4]`) with no `UNIQUE (tenant_slug, invoice_number)` / `UNIQUE (tenant_slug, entry_number)` constraint.
- **Risk:** Fails statutory sequential-numbering audit requirements (e.g., ZATCA/GCC VAT invoice continuity) and risks random collisions (1-in-65,536 per month).

### `DEF-10` — Silent Snapshot Fetch Failure & Static Display-Only FX Rates (`MEDIUM`)
- **Evidence:** `App.tsx:3363-3372` swallows `/api/commerce/snapshot` network/HTTP errors in `.catch(() => {})` leaving default empty state with no error banner; `landingDefaults.ts:200` hardcodes static `CURRENCY_RATES` (`USD`/`SAR`/`AED`/`YER`) used only for UI multiplication (`AccountingSystemHub.tsx:86`).
- **Risk:** Operators could mistake a backend timeout for a `$0.00` workspace, or treat static SAR/AED/YER conversions as official IAS 21 translated balances.

### `DEF-11` — Missing `created_by` & Governance Audit Trail on Accounting Writes (`MEDIUM`)
- **Evidence:** `eemp_api.py:3017-3028` omits `created_by`/`approved_by` on `accounting_journal_entries`, and `L3213-3471` never write to `eemp.governance_audit_logs` (`L1501,14558`).
- **Risk:** Impossible to prove which operator issued an invoice, recorded a payment, or posted a manual journal adjustment during an audit.
