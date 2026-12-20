# 02 — Accounting Modules Inventory

**Audit Date:** 2026-12-20  
**Scope:** End-to-end inventory across PostgreSQL (`eemp_db`, `eemp_tenant_eemp`, `eemp_tenant_auslob`), Backend (`eemp_api.py`), Frontend (`src/`), and Tests.

---

## 1. PostgreSQL Database Inventory (Read-Only Live Inspection)

### 1.1 Main Control-Plane Database (`eemp_db`)
| Table | Schema | Live Rows | Purpose & GL Integration Status |
| :--- | :---: | :---: | :--- |
| `eemp.subscription_payments` | `eemp_api.py:1648` | `0` | SaaS tenant subscription payment submissions/approvals. **Disconnected from GL** (posts no journal entries). |
| `eemp.client_payments` | `eemp_api.py:1439` | `0` | Main-DB template/legacy payment table. **Disconnected from GL.** |
| `eemp.ai_payment_submissions` | Main DB | `0` | AI add-on/credit payment submissions. **Disconnected from GL.** |

### 1.2 Tenant Database: `eemp_tenant_eemp` (`eemp` Workspace)
| Table | Defined At | Live Rows | Monetary Column Types | Referential / Constraint Posture |
| :--- | :--- | :---: | :--- | :--- |
| `eemp.accounting_accounts` | `eemp_api.py:2958` | `13` | N/A | `UNIQUE (tenant_slug, code)`. Flat structure (no `parent_code`, `is_control`, `is_active`). |
| `eemp.accounting_invoices` | `eemp_api.py:2972` | `0` | `NUMERIC(12,2)` (`subtotal_usd`, `tax_amount_usd`, `total_usd`, `paid_usd`), `NUMERIC(5,2)` (`tax_rate_percent`), `JSONB` (`line_items`) | `PRIMARY KEY (id)`, index `idx_acc_inv_tenant`. No `UNIQUE (tenant_slug, invoice_number)`, no FK to `direct_customers`, no `idempotency_key`. |
| `eemp.accounting_expenses` | `eemp_api.py:3000` | `0` | `NUMERIC(12,2)` (`amount_usd`) | `PRIMARY KEY (id)`, index `idx_acc_exp_tenant`. No FK on `account_code` → `accounting_accounts`, no vendor master FK. |
| `eemp.accounting_journal_entries` | `eemp_api.py:3017` | `0` | `JSONB` (`lines` array with `debitUsd`/`creditUsd`) | `PRIMARY KEY (id)`, index `idx_acc_je_tenant`. **No normalized `journal_lines` table**, no FK to `accounting_accounts`, no DB check enforcing balanced lines, no `created_by`/`approved_by`/`status`/`period_id`. |
| `eemp.client_payments` | `eemp_api.py:1439` | `0` | `amount_usd` | Tenant portal/client payment tracking (`L6015-6165`). **Disconnected from `accounting_invoices` and `accounting_journal_entries`.** |

### 1.3 Tenant Database: `eemp_tenant_auslob` (`auslob` Isolated Workspace)
| Table | Live Rows | Observation |
| :--- | :---: | :--- |
| `eemp.client_payments` | `0` | Present from base tenant provisioning. |
| `eemp.accounting_*` | Not yet initialized | Lazy-created by `_ensure_commerce_accounting_schema` on first authenticated `auslob` accounting request — confirms **strict physical isolation** from `eemp`. |

---

## 2. Seeded Default Chart of Accounts (`eemp_api.py:2853-2936`)

13 flat accounts seeded idempotently per tenant via `ON CONFLICT (tenant_slug, code) DO NOTHING` (`L3039-3048`):

| Code | Account Name (EN) | Type | Normal Side | Active Posting Routes |
| :---: | :--- | :--- | :---: | :--- |
| `1010` | Cash & Bank Operating | `asset` | `debit` | Invoice payment (`bank_transfer` etc.), Expense payment |
| `1020` | Payment Gateway Clearing | `asset` | `debit` | Invoice/Expense payment (`card_gateway`, `mada_apple_pay`, `usdt_trc20`) |
| `1100` | Accounts Receivable | `asset` | `debit` | DR on Invoice creation; CR on Payment settlement |
| `2100` | Accounts Payable | `liability` | `credit` | **Seeded only — never posted by any automated route** (Manual JE only) |
| `2200` | VAT / Tax Payable | `liability` | `credit` | CR on Invoice creation when `tax_amount > 0` |
| `3010` | Owner Equity / Retained Earnings | `equity` | `credit` | **Seeded only — no closing/roll-forward route** (Manual JE only) |
| `4010` | SaaS Subscription Revenue | `revenue` | `credit` | CR on Invoice creation (`engagementModel === 'saas'`) |
| `4020` | One-Time Project Revenue | `revenue` | `credit` | CR on Invoice creation (`engagementModel !== 'saas'`) |
| `5010` | AI Compute & API Costs | `expense` | `debit` | DR on Expense (`category='ai_compute'`) |
| `5020` | Cloud & Domain Hosting | `expense` | `debit` | DR on Expense (`category='cloud_domains'`) |
| `5030` | Paid Media & Ad Spend | `expense` | `debit` | DR on Expense (`category='media_spend'`) |
| `5040` | Contractors & Delivery | `expense` | `debit` | DR on Expense (`category='contractors'`) |
| `5050` | Payment Fees / Operations | `expense` | `debit` | DR on Expense (`category='payment_fees'` or `'operations'`) |

---

## 3. Backend API Inventory (`eemp_api.py`)

### 3.1 Core Accounting Endpoints
| Method & Route | Handler & Line | Auth / Tenant Guard | DB Writes / Behavior |
| :--- | :--- | :--- | :--- |
| `GET /api/commerce/snapshot` | `commerce_snapshot` (`L3200`) | `require_authenticated_scope(..., allow_all=False)` + `_reject_portal_client` | Ensures schema + 13 COA rows; returns COA, last `200` invoices, last `200` expenses, last `300` JEs (`L3061-3180`). |
| `POST /api/commerce/invoices` | `commerce_create_invoice` (`L3213`) | `_resolve_commerce_tenant` + CSRF | Inserts `accounting_invoices` + auto-posts balanced JE (`DR 1100` / `CR 4010|4020` + `CR 2200`). Uses Python `float` + `round(..., 2)`. |
| `POST /api/commerce/invoices/{invoice_id}/record-payment` | `commerce_record_invoice_payment` (`L3297`) | `_resolve_commerce_tenant` + CSRF | Updates `paid_usd`, `status` (`partial`/`paid`) + auto-posts balanced JE (`DR 1010|1020` / `CR 1100`). **No `FOR UPDATE` lock.** |
| `POST /api/commerce/expenses` | `commerce_create_expense` (`L3366`) | `_resolve_commerce_tenant` + CSRF | Inserts `accounting_expenses` + auto-posts balanced JE (`DR 5010..5050` / `CR 1010|1020`). Immediate cash basis (bypasses `2100` AP). |
| `POST /api/commerce/journal-entries` | `commerce_create_journal_entry` (`L3424`) | `_resolve_commerce_tenant` + CSRF | Validates codes in `accounting_accounts`, requires `>=2` lines and `abs(dr-cr) < 0.01`, inserts `source_type='manual'` JE. |

### 3.2 Adjacent / Disconnected Billing & Payment Endpoints
| Route Group | Lines in `eemp_api.py` | Relationship to Accounting GL |
| :--- | :--- | :--- |
| Subscription Payments (`eemp.subscription_payments`) | `L5718–5955` | **No GL posting.** Approving a subscription payment does not create an invoice or credit `4010`. |
| Client Payments (`eemp.client_payments`) | `L6015–6165` | **No GL posting.** Recording/approving a client payment does not settle `accounting_invoices` or post Cash/AR JEs. |

---

## 4. Frontend UI & Configuration Inventory (`src/`)

| File | Lines | Role & Implemented Capabilities | Gaps Observed |
| :--- | :---: | :--- | :--- |
| [AccountingSystemHub.tsx](file:///srv/eemp/app/src/components/AccountingSystemHub.tsx) | 1,073 | 5-tab console: Invoices (`invoices`), General Ledger (`ledger`), Chart & Trial Balance (`trial_balance`), Profit & Loss (`pnl`), Expenses (`expenses`). Includes opening-balance clarity banner (`L507–521`), CSV export, print, currency display switcher. | Computes Trial Balance & P&L client-side from capped snapshot (`LIMIT 300`); no Balance Sheet, Cash Flow, AR/AP Aging, reversal button, credit note form, or COA editor. |
| [App.tsx](file:///srv/eemp/app/src/App.tsx) | `L3363, 5065` | Fetches `/api/commerce/snapshot?tenantSlug=...` with `workspaceAuthHeaders` + `X-Tenant-Slug` and passes `snapshot` to `AccountingSystemHub`. | Silent `.catch(() => {})` retains stale/empty initial state if fetch fails; snapshot is not re-fetched automatically on tab focus. |
| [landingDefaults.ts](file:///srv/eemp/app/src/data/landingDefaults.ts) | `L200` | Static `CURRENCY_RATES` (`USD`, `SAR`, `AED`, `YER`) display multiplier. | Hardcoded static FX rates; no historical or backend-managed FX table. |
| [enterpriseOps.ts](file:///srv/eemp/app/src/types/enterpriseOps.ts) | Types | TypeScript interfaces (`AccountingInvoice`, `CommerceAndAccountingSnapshot`, etc.). | No types for `FiscalPeriod`, `CreditNote`, `VendorBill`, `BankStatement`, `Budget`, or `AuditEntry`. |

---

## 5. Automated Testing Inventory

| Test Category | Files Found in `/srv/eemp/app` | Status |
| :--- | :---: | :--- |
| Backend Python Unit / Integration Tests (`pytest`) | `0` | **MISSING** |
| Frontend Component / UI Tests (`vitest` / `playwright`) | `0` | **MISSING** |
| Financial Math / Concurrency / Idempotency Tests | `0` | **MISSING** |
| Multi-Tenant Accounting Isolation Regression Suite | `0` (verified manually via Step 4 QA script only) | **MISSING (Automated)** |
