# 12 — Evidence, Source References & Final Audit Answers

**Audit Date:** 2026-12-20  
**Scope:** Consolidated source-code, endpoint, and PostgreSQL evidence table plus direct answers to all 15 final questions in Section 39 (Q40–Q54) of [Comprehensive Accounting System Audit.md](../legacy-firebase/Comprehensive%20Accounting%20System%20Audit.md).

---

## 1. Consolidated Source & Database Evidence

### 1.1 Backend Source (`eemp_api.py`)
| Component / Route | File & Lines | Verified Purpose / Evidence |
| :--- | :--- | :--- |
| Auth, CSRF & Tenant Scope | [eemp_api.py](file:///srv/eemp/app/eemp_api.py#L895-L913), [L989](file:///srv/eemp/app/eemp_api.py#L989), [L1184](file:///srv/eemp/app/eemp_api.py#L1184) | HMAC double-submit CSRF middleware, `require_authenticated_scope(allow_all=False)`, `_reject_portal_client`. |
| Default 13-Account COA | [eemp_api.py](file:///srv/eemp/app/eemp_api.py#L2853-L2867) | `1010, 1020, 1100, 2100 (VAT), 2200 (Deferred SaaS Rev), 3010, 4010, 4020, 5010–5050` (no AP account). |
| Expense Category Map | [eemp_api.py](file:///srv/eemp/app/eemp_api.py#L2937-L2945) | Maps `ai_compute`, `cloud_domains`, `contractors`, `payment_fees`, `media_spend`, `operations` → `5010–5050`. |
| Accounting DDL & Seeding | [eemp_api.py](file:///srv/eemp/app/eemp_api.py#L2950-L3050) | Creates `accounting_accounts`, `accounting_invoices` (`NUMERIC(12,2)`), `accounting_expenses` (`NUMERIC(12,2)`), `accounting_journal_entries` (`lines JSONB`); seeds 13 COA rows. |
| Snapshot Query (`LIMIT 300`) | [eemp_api.py](file:///srv/eemp/app/eemp_api.py#L3061-L3180) | `_load_commerce_snapshot` (`LIMIT 200` invoices/expenses, `LIMIT 300` JEs at `L3150`). |
| Accounting Write Endpoints | [eemp_api.py](file:///srv/eemp/app/eemp_api.py#L3184-L3471) | `GET /api/commerce/snapshot` (`L3200`), `POST /api/commerce/invoices` (`L3213`), `record-payment` (`L3297`, no `FOR UPDATE`), `expenses` (`L3366`), `journal-entries` (`L3424`). |
| Disconnected Payment Routes | [eemp_api.py](file:///srv/eemp/app/eemp_api.py#L5718-L6165) | `eemp.subscription_payments` (`L5823,5932`) & `eemp.client_payments` (`L6014,6064,6143`) — zero GL posting. |
| Governance Audit Logs | [eemp_api.py](file:///srv/eemp/app/eemp_api.py#L1501), [L14558](file:///srv/eemp/app/eemp_api.py#L14558), [L15466](file:///srv/eemp/app/eemp_api.py#L15466) | Exists for workspace governance, but **never called** by accounting write handlers. |

### 1.2 Frontend Source (`src/`)
| File & Lines | Verified Purpose / Evidence |
| :--- | :--- |
| [AccountingSystemHub.tsx](file:///srv/eemp/app/src/components/AccountingSystemHub.tsx#L33-L149) | `round2` JS float math, client-side `trialBalance` (`L101-134`), KPI balances (`4010`, `4020`, `1100`, `2100`). |
| [AccountingSystemHub.tsx](file:///srv/eemp/app/src/components/AccountingSystemHub.tsx#L480-L525) | 5 tabs (`invoices`, `ledger`, `trial_balance`, `pnl`, `expenses`) + opening-balance clarity banner (`L507-521`). |
| [AccountingSystemHub.tsx](file:///srv/eemp/app/src/components/AccountingSystemHub.tsx#L840-L975) | Trial Balance & P&L rendering (`SaaS` vs `One-Time` split). |
| [App.tsx](file:///srv/eemp/app/src/App.tsx#L3363-L3372), [L5065](file:///srv/eemp/app/src/App.tsx#L5065) | Fetches `/api/commerce/snapshot?tenantSlug=...` with silent `.catch(() => {})`; mounts `AccountingSystemHub`. |
| [landingDefaults.ts](file:///srv/eemp/app/src/data/landingDefaults.ts#L200) | Static frontend `CURRENCY_RATES` (`USD`, `SAR`, `AED`, `YER`). |

### 1.3 Live PostgreSQL Inspection (Read-Only)
| Database | Tables & Live Row Counts |
| :--- | :--- |
| `eemp_db` (Main Control Plane) | `eemp.subscription_payments`: `0`, `eemp.client_payments`: `0`, `eemp.ai_payment_submissions`: `0`. |
| `eemp_tenant_eemp` (`eemp`) | `eemp.accounting_accounts`: `13`, `eemp.accounting_invoices`: `0`, `eemp.accounting_expenses`: `0`, `eemp.accounting_journal_entries`: `0`, `eemp.client_payments`: `0`. |
| `eemp_tenant_auslob` (`auslob`) | `eemp.client_payments`: `0`; `accounting_*` tables untouched (strict DB isolation confirmed). |

---

## 2. Direct Answers to Final Audit Questions (Audit Spec Section 39 / Q40–Q54)

1. **Is the accounting system truly integrated end-to-end? (Q40)** — **No.** Invoices, settlements, and expenses post atomically to `accounting_journal_entries`, but `client_payments`, `subscription_payments`, and `direct_customers` are disconnected from the GL.
2. **Which accounting modules exist? (Q41)** — Seeded 13-account COA (`accounting_accounts`), AR invoicing & payment settlement (`accounting_invoices`), cash-basis expenses (`accounting_expenses`), manual/auto GL entries (`accounting_journal_entries`), and client-side Trial Balance & P&L UI (`AccountingSystemHub.tsx`).
3. **Which modules are completely missing? (Q42)** — Fiscal years & period locking/closing, Accounts Payable sub-ledger, Bank Reconciliation, Balance Sheet, Cash Flow Statement (IAS 7), Equity Statement, AR/AP Aging, Budgeting, Journal Approvals/Reversals/Credit Notes, and Automated Accounting Tests.
4. **Which modules are partially implemented? (Q43)** — Chart of Accounts (flat, no CRUD/locks), General Ledger (JSONB lines, no reversals/audit trail), AR (no credit notes/aging/IFRS 15 deferral), Cash/Bank (account mapping only), Multi-Currency (static UI multiplier only), Tax (output VAT `2100` only), and Reporting (TB & P&L capped at 300 JEs).
5. **Which accounting operations do not work reliably at scale? (Q44)** — Trial Balance & P&L silently break past `300` JEs (`DEF-03`); concurrent `record-payment` lacks `FOR UPDATE` (`DEF-04`); SaaS invoices bypass seeded `2200` Deferred Revenue (`DEF-07`); `App.tsx:3370` silently swallows snapshot fetch failures (`DEF-10`).
6. **Is the journal entry & posting cycle sound? (Q45)** — **Partially for single-user MVP, unsound for enterprise.** Atomic commits work, but `float` math, untyped `JSONB` lines without DB balance/FK triggers, missing idempotency, missing approvals, and missing reversals prevent statutory reliance.
7. **Can the balances and financial statements be trusted? (Q46)** — **Only below 300 JEs for simple cash/AR tracking.** Not trustworthy for audited statements due to `LIMIT 300` truncation, missing period cutoffs, disconnected payment tables, and missing Balance Sheet/Cash Flow.
8. **Are currencies and exchange rates handled properly? (Q47)** — **No.** Ledger is USD-only and `CURRENCY_RATES` (`landingDefaults.ts:200`) is a hardcoded frontend multiplier with zero IAS 21 historical rate or FX gain/loss accounting.
9. **Are financial closing and fiscal year management complete? (Q48)** — **No (`0/100`).** No fiscal years, no period open/close/lock, and no closing entries into `3010` Retained Earnings.
10. **Are internal controls and permissions sufficient? (Q49)** — **Strong for tenant/portal isolation (`401`/`403` + DB-per-tenant + CSRF); insufficient for internal accounting controls.** Missing granular accounting RBAC, Maker-Checker SoD, `created_by`/audit logging, control-account locks, and period lock permissions.
11. **Is cross-module integration accurate and reliable? (Q50)** — **No.** `client_payments` and `subscription_payments` do not post to the GL, and `accounting_invoices` lacks a foreign key to `direct_customers`.
12. **Are core professional accounting requirements unsupported? (Q51)** — **Yes:** normalized `journal_lines` with DB constraints, `Decimal` precision, `Idempotency-Key`, period locking, reversals/credit notes, Balance Sheet/Cash Flow, AP sub-ledger, bank reconciliation, and automated tests.
13. **What risks block real statutory/production adoption? (Q52)** — `DEF-01` (`float` math), `DEF-02` (`JSONB` lines without DB constraints), `DEF-03` (`LIMIT 300` TB/P&L corruption), `DEF-04` (race/retry double-posting), `DEF-05` (disconnected payment tables), `DEF-06` (no period locking), and zero automated tests.
14. **What must be implemented first? (Q53)** — **Phase 1 (P0):** `Decimal` precision, normalized `accounting_journal_lines` with FK + balance/immutability triggers, server-side SQL Trial Balance/P&L/Balance Sheet, `Idempotency-Key` + `SELECT ... FOR UPDATE`, sequential `UNIQUE` doc numbers, and P0 `pytest` suite (see [11-Recommended-Implementation-Roadmap.md](file:///srv/eemp/app/docs/accounting-audit/11-Recommended-Implementation-Roadmap.md)).
15. **What is the system's true maturity level compared to enterprise accounting ERPs? (Q54)** — **26.1 / 100 — Weak (`ضعيف` — `< 40%`)** against enterprise accounting benchmarks: a cleanly isolated, functional double-entry MVP for small-agency invoicing/expenses, not yet an audit-ready accounting system.
