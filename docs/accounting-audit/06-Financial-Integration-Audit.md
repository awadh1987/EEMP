# 06 — Financial Integration Audit

**Audit Date:** 2026-12-20  
**Scope:** End-to-end trace of all financial events across EEMP modules (Invoices, Settlements, Expenses, Manual JEs, Client Payments, Subscription Payments, Client Deliverables/CRM) and explicit scoping of `NOT APPLICABLE` ERP modules.

---

## 1. End-to-End Financial Event Trace Matrix

| Financial Event | Source UI / Trigger | Backend Endpoint (`eemp_api.py`) | Tables Written | DR / CR Posting | Atomic Commit? | Idempotent? | Reversal / Credit Note? | Source Traceability |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| **Tax Invoice Issuance** | `AccountingSystemHub.tsx:157` | `POST /api/commerce/invoices` (`L3213`) | `accounting_invoices` + `accounting_journal_entries` | `DR 1100` (Total) / `CR 4010\|4020` (Subtotal) + `CR 2100` (VAT if `>0`) | Yes (1 TX) | **No** | **No** | `source_ref = invoice_number` (string, no FK) |
| **Invoice Settlement (Partial/Full)** | `AccountingSystemHub.tsx:195` | `POST /api/commerce/invoices/{id}/record-payment` (`L3297`) | `accounting_invoices` (`UPDATE`) + `accounting_journal_entries` | `DR 1010\|1020` (Applied) / `CR 1100` (Applied) | Yes (1 TX, **no `FOR UPDATE`**) | **No** | **No** | `source_ref = invoice_number`, `source_type = 'invoice_payment'` |
| **Operating Expense** | `AccountingSystemHub.tsx:227` | `POST /api/commerce/expenses` (`L3366`) | `accounting_expenses` + `accounting_journal_entries` | `DR 5010..5050` (Amount) / `CR 1010\|1020` (Amount) | Yes (1 TX) | **No** | **No** | `source_ref = EXP-...` (string, no FK) |
| **Manual Journal Entry** | `AccountingSystemHub.tsx:263` | `POST /api/commerce/journal-entries` (`L3424`) | `accounting_journal_entries` | User-supplied lines (validated against `accounting_accounts`) | Yes (1 TX) | **No** | **No** | `source_ref = entry_number`, `source_type = 'manual'` |
| **Client Portal Payments** | Portal / Agency Billing UI | `POST/PATCH /api/tenants/{slug}/client-payments` (`L6064,6143`) | `eemp.client_payments` only | **NONE — Disconnected from GL** | N/A | **No** | **No** | `invoice_ref` text field only; unlinked to `accounting_invoices` |
| **SaaS Subscription Payments** | Tenant Billing / Super-Admin UI | `POST /api/tenants/{slug}/billing/payments` (`L5823`), `PATCH /api/platform/billing/payments/{id}` (`L5932`) | `eemp.subscription_payments` (`eemp_db`) only | **NONE — Disconnected from GL** | N/A | **No** | **No** | No invoice or JE created on approval |
| **Client Deliverables & CRM (`direct_customers`)** | Studio / Client Switcher | `/api/workspace/clients/*`, `/api/workspace/clients/{id}/deliverables` | `direct_customers`, `client_deliverables` | **NONE — No billing/cost link** | N/A | Slot upsert (`client_deliverables`) | N/A | `accounting_invoices` stores free-text `company_name`/`email`, not `customer_id` FK |

---

## 2. Detailed Cross-Module Integration Findings

### 2.1 Working Atomic Sub-Ledger Postings (Within `AccountingSystemHub`)
- **Invoices → GL (`L3266-3288`):** Creating an invoice inserts both `accounting_invoices` and `accounting_journal_entries` inside the same `with connect_tenant_db(tenant) as conn:` transaction before `conn.commit()`. Tax (`2100` VAT Payable) and Revenue (`4010` SaaS / `4020` One-Time) match `total = subtotal + tax_amount` (`L3238-3264`).
- **Payments → GL (`L3334-3360`):** Recording payment updates `paid_usd`/`status` and inserts `invoice_payment` JE in one DB transaction, mapping digital rails (`card_gateway`, `mada_apple_pay`, `usdt_trc20`) to `1020` Clearing and bank wires to `1010` Operating Cash (`L3307`).
- **Expenses → GL (`L3399-3416`):** Category mapping (`_EXPENSE_CATEGORY_ACCOUNT_MAP:2937`) maps categories deterministically to `5010`–`5050` (`ai_compute→5010`, `cloud_domains→5020`, `contractors→5030`, `payment_fees→5040`, `media_spend/operations→5050`) and posts atomically against `1010`/`1020`.

### 2.2 Critical Integration Breaks
1. **`client_payments` ↔ `accounting_invoices` / GL Disconnect (`CRITICAL`):**
   - `eemp.client_payments` (`L1439,6014-6165`) tracks portal/direct client payment proofs and status approvals per tenant, yet approving a payment (`PATCH /api/tenants/{slug}/client-payments/{id}`) performs **zero** update to `accounting_invoices.paid_usd` and creates **zero** GL journal entry.
2. **`subscription_payments` ↔ `4010`/`2200` GL Disconnect (`CRITICAL`):**
   - `eemp.subscription_payments` (`L1648,5823-5955`) resides in the main control-plane DB (`eemp_db`), while `accounting_journal_entries` resides in tenant DBs (`eemp_tenant_<slug>`). Approving a subscription payment does not post revenue (`4010`) or deferred revenue (`2200`) into the platform agency's tenant ledger (`eemp_tenant_eemp`).
3. **CRM (`direct_customers`) ↔ AR (`accounting_invoices`) Disconnect (`MEDIUM`):**
   - `accounting_invoices` (`L2972-2996`) has no `client_id` / `customer_id` foreign key pointing to `eemp.direct_customers` (e.g., `CUST-EEMP-EVENTS`). Invoices match clients only by free-text `company_name` and `email`, preventing reliable per-client AR balances, customer statements, or client-profitability rollups.
4. **No Outbox, Event Bus, or Reversal Chain (`HIGH`):**
   - There is no transactional outbox or centralized `AccountingPostingEngine` service. Posting logic is inline inside 3 separate HTTP route handlers (`L3254`, `L3344`, `L3389`), and there are no credit notes, void flows, or reversing JEs when an invoice or expense is cancelled.
5. **Payment Gateway Fee & Clearing Settlement Gap (`MEDIUM`):**
   - `DEFAULT_PAYMENT_METHODS` (`L2869-2905`) declares gateway fee percentages (`2.9%` card, `1.75%` Mada), but `commerce_record_invoice_payment` (`L3297`) never posts gateway fees to `5040` (`Payment Gateway & Banking Fees`) or transfers settled clearing balances from `1020` to `1010`.

---

## 3. Out-of-Scope (`NOT APPLICABLE`) ERP Integrations

| ERP Module | Status | Rationale |
| :--- | :---: | :--- |
| Inventory & Warehouse Operations | `NOT APPLICABLE` | EEMP is a digital marketing SaaS/agency platform with zero physical stock. |
| Manufacturing / BOM / Production | `NOT APPLICABLE` | No physical goods manufacturing. |
| Point of Sale (POS) | `NOT APPLICABLE` | Digital B2B agency & SaaS checkout only. |
| Payroll & HR Benefits | `NOT APPLICABLE` | Agency contractors are expensed via `5030`; payroll module is outside EEMP product scope. |
| Fixed Assets / Procurement 3-Way Match | `NOT APPLICABLE` | No physical PO/goods-receipt/fixed-asset lifecycle in EEMP. |
