# 03 — Accounting Requirements Matrix (Domains A–P)

**Rating Scale:** `IMPLEMENTED` · `PARTIALLY IMPLEMENTED` · `IMPLEMENTED BUT DEFECTIVE` · `MISSING` · `NOT VERIFIED` · `NOT APPLICABLE`  
**Severity:** `CRITICAL` · `HIGH` · `MEDIUM` · `LOW`

---

## Domain A — Financial Foundation & Accounting Configuration
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Chart of Accounts (COA) | `PARTIALLY IMPLEMENTED` | `MEDIUM` | 13 flat accounts seeded (`eemp_api.py:2853,3039`); no COA CRUD UI, no hierarchy/parent codes, no deactivation flag. |
| Account Types & Normal Sides | `IMPLEMENTED` | `LOW` | `account_type` (`asset`/`liability`/`equity`/`revenue`/`expense`) & `normal_side` stored (`L2963-2964`). |
| Control Accounts & Sub-ledger Locks | `MISSING` | `HIGH` | Manual JEs can post directly to `1100` AR, `2100` AP, or `2200` VAT without restriction (`L3444`). |
| Auto-Posting Account Mapping | `PARTIALLY IMPLEMENTED` | `MEDIUM` | Hardcoded in Python (`_EXPENSE_CATEGORY_ACCOUNT_MAP:2937`, `1010`/`1020`/`1100`/`2200`/`4010`/`4020`); not configurable per tenant. |
| Document Numbering Sequences | `IMPLEMENTED BUT DEFECTIVE` | `MEDIUM` | Random hex suffixes (`JE-YYYYMM-XXXX`, `EXP-YYYYMM-XXXX`, `L3343,3386`); not sequential/gap-free and lacks `UNIQUE` DB constraint. |
| Fiscal Years, Periods & Accounting Policies | `MISSING` | `CRITICAL` | No tables or configuration for fiscal calendar, accounting periods, or policy metadata. |

## Domain B — General Ledger (GL)
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Manual & Auto Journal Entries | `PARTIALLY IMPLEMENTED` | `HIGH` | `POST /api/commerce/journal-entries` (`L3424`) + auto JEs on invoice/payment/expense; stored as untyped `JSONB` lines with `float` math. |
| Journal Balance Enforcement | `IMPLEMENTED BUT DEFECTIVE` | `CRITICAL` | App-layer check `abs(tot_d - tot_c) >= 0.01` (`L3454`) uses `float`; **no DB-level constraint** or normalized `journal_lines` table. |
| Journal Approval & Posting Lifecycle | `MISSING` | `HIGH` | Entries post immediately as final; no `draft → pending_approval → posted` workflow. |
| Journal Reversal / Reversing / Recurring / Accruals | `MISSING` | `HIGH` | No reversal endpoint (`reversed_entry_id`), no recurring templates, no accrual/adjustment workflow. |
| Opening Balances & Account Reconciliation | `MISSING` | `MEDIUM` | No dedicated opening balance wizard or GL account reconciliation / suspense clearing workflow. |
| Trial Balance & Account Ledger | `IMPLEMENTED BUT DEFECTIVE` | `CRITICAL` | Computed client-side in `AccountingSystemHub.tsx:96-119` over `_load_commerce_snapshot`'s `LIMIT 300` JEs (`L3150`); breaks past 300 entries. |
| Journal Audit Trail (`created_by` / `approved_by`) | `MISSING` | `HIGH` | `accounting_journal_entries` (`L3017-3028`) has no `created_by`, `posted_by`, or immutable audit log link. |

## Domain C — Accounts Receivable (AR)
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Sales Invoices & Partial/Full Collections | `PARTIALLY IMPLEMENTED` | `CRITICAL` | `POST /api/commerce/invoices` (`L3213`) & `record-payment` (`L3297`) post balanced JEs; lacks `FOR UPDATE` lock & `Idempotency-Key`. |
| Credit Notes, Debit Notes & Write-offs | `MISSING` | `HIGH` | No credit/debit memo endpoints or bad-debt provision / write-off flow. |
| AR Aging, Customer Statements & Credit Limits | `MISSING` | `MEDIUM` | No 30/60/90-day aging report, customer statement export, or credit limit check; invoices not FK-linked to `direct_customers.id`. |
| Advance Payments & Revenue Recognition (IFRS 15) | `MISSING` | `HIGH` | SaaS/retainer invoices recognize 100% revenue immediately on issue date (`L3280`) with no Deferred Revenue liability account. |

## Domain D — Accounts Payable (AP)
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Vendor Master, Purchase Bills & AP Aging | `MISSING` | `HIGH` | `2100` AP is seeded (`L2853`) but unused; `POST /api/commerce/expenses` (`L3366`) credits Cash directly (cash-basis only). |
| Payment Scheduling, Withholding Tax, Duplicate Check | `MISSING` | `MEDIUM` | No AP bill payment runs, WHT calculation, or duplicate vendor-invoice detection. |
| 3-Way Match (PO / Receipt / Invoice) | `NOT APPLICABLE` | `LOW` | Service/agency SaaS with no physical inventory purchasing or warehouse receiving. |

## Domain E — Cash & Bank Management
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Cash / Clearing Account Mapping | `PARTIALLY IMPLEMENTED` | `MEDIUM` | Maps `card_gateway`/`mada_apple_pay`/`usdt_trc20` → `1020`, others → `1010` (`L3307,3379`). |
| Bank Accounts, Transfers, Cheques, Petty Cash | `MISSING` | `HIGH` | No bank account registry, inter-bank transfers, cheque tracking, or petty cash module. |
| Bank Statement Import & Reconciliation | `MISSING` | `HIGH` | No OFX/CSV bank feed import, statement matching, or reconciled cash position report. |

## Domain F — Multi-Currency Management
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Display Currency Switcher (`USD`/`SAR`/`AED`/`YER`) | `PARTIALLY IMPLEMENTED` | `MEDIUM` | Frontend-only static multiplier (`landingDefaults.ts:200`, `AccountingSystemHub.tsx:86`). |
| Historical FX Rates, Transaction FX Lock, IAS 21 Gain/Loss | `MISSING` | `HIGH` | All ledger postings stored in USD only; no FX rate table, no realized/unrealized FX revaluation. |

## Domain G — Fixed Assets Management
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Asset Register, Capitalization, Depreciation, Disposal | `NOT APPLICABLE` | `LOW` | Digital marketing/SaaS platform — optional only if an agency elects to track internal hardware/equipment inside EEMP. |

## Domain H — Cost & Management Accounting
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Expense Categories & SaaS vs. One-Time Revenue Split | `PARTIALLY IMPLEMENTED` | `LOW` | 5 expense accounts (`5010–5050`) + `4010`/`4020` split in P&L (`AccountingSystemHub.tsx:868`). |
| Cost Centers, Profit Centers, Client/Project P&L | `MISSING` | `MEDIUM` | No `client_id` / `project_id` / `cost_center_id` dimensions on journal lines. |
| Product / Manufacturing / Standard Costing | `NOT APPLICABLE` | `LOW` | SaaS & digital agency platform; no physical manufacturing. |

## Domain I — Budgeting & Financial Planning
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Annual/Dept/Project Budgets, Actual vs. Budget, Forecasts | `MISSING` | `MEDIUM` | Zero budget tables, endpoints, or variance reporting in backend or UI. |

## Domain J — Tax Management
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Output VAT Calculation & Liability Posting | `PARTIALLY IMPLEMENTED` | `MEDIUM` | Invoice `taxRatePercent` (0–50%) credits `2200` (`L3234,3280`). |
| Input VAT, Withholding Tax, Exemptions, Tax Returns | `MISSING` | `HIGH` | Expenses have no input VAT split; no effective-date tax rules, tax reconciliation, or VAT return export. |

## Domain K — Financial Closing & Fiscal Year Management
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Fiscal Year Setup, Period Open/Close/Lock | `MISSING` | `CRITICAL` | No period table or posting date lock anywhere in `eemp_api.py`. |
| Month-End/Year-End Closing & Retained Earnings Roll-Forward | `MISSING` | `CRITICAL` | No P&L closing entries into `3010` or post-closing trial balance. |

## Domain L — Financial Statements & Reporting
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Trial Balance & Income Statement (P&L) | `IMPLEMENTED BUT DEFECTIVE` | `CRITICAL` | Rendered in `AccountingSystemHub.tsx:840-930`, but derived client-side from `LIMIT 300` JEs (`eemp_api.py:3150`). |
| Balance Sheet, Cash Flow (IAS 7), Equity Statement | `MISSING` | `HIGH` | None of these 3 core IAS 1/IAS 7 financial statements exist. |
| Comparative Periods, Drill-down, Excel/PDF Export | `PARTIALLY IMPLEMENTED` | `MEDIUM` | Basic CSV export & browser print exist; no comparative periods, no PDF statement layout, no source-document drill-down. |

## Domain M — Financial Consolidation & Multi-Company
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Group COA, Intercompany Eliminations, Consolidated FS | `NOT APPLICABLE` | `LOW` | EEMP is a multi-tenant SaaS isolating independent customer workspaces (`eemp` vs. `auslob`), not a corporate group consolidation ERP. |

## Domain N — Internal Control & Financial Governance
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Multi-Tenant Isolation & Portal Blocking | `IMPLEMENTED` | `CRITICAL` | Physical DB-per-tenant + `require_authenticated_scope(allow_all=False)` + `_reject_portal_client` + CSRF (`401`/`403` verified). |
| Granular Accounting RBAC & Maker-Checker SoD | `MISSING` | `HIGH` | All workspace staff roles have unrestricted invoice/expense/JE posting rights; no approval limits or SoD. |
| Immutable Audit Trail & Duplicate Prevention | `MISSING` | `CRITICAL` | No `created_by` on JEs, no `Idempotency-Key`, no duplicate invoice/payment guard. |

## Domain O — Accounting Standards & Compliance (IAS / IFRS)
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| IAS 1 (FS Presentation) & IAS 7 (Cash Flows) | `MISSING` | `HIGH` | Only P&L & TB exist; missing Balance Sheet, Cash Flow, Equity Statement, Notes. |
| IAS 8 (Policies/Errors), IAS 10, IAS 12, IAS 37, IFRS 9 | `MISSING` | `MEDIUM` | No error-correction reversal trail, deferred tax, provisions, or ECL bad-debt allowance. |
| IAS 21 (FX Rates) & IFRS 15 (Revenue from Contracts) | `MISSING` | `HIGH` | Static UI FX only; no deferred revenue recognition over SaaS subscription terms. |
| IAS 2 (Inventory), IAS 16 (PPE), IAS 19, IAS 36, IFRS 16 | `NOT APPLICABLE` | `LOW` | Outside EEMP's SaaS/digital agency bookkeeping scope (requires specialist review only if agency adopts full corporate ERP scope). |

## Domain P — Platform / ERP Financial Integration & Technical Integrity
| Requirement | Status | Severity | Evidence & Notes |
| :--- | :--- | :---: | :--- |
| Invoices & Expenses Auto-Posting to GL | `IMPLEMENTED` | `HIGH` | Atomic single-transaction DB commit in `eemp_api.py:3266-3288,3399-3416`. |
| `client_payments` & `subscription_payments` GL Sync | `MISSING` | `CRITICAL` | Completely isolated tables/routes (`L5718-6165`) with zero GL integration. |
| `Decimal` Precision & Normalized `journal_lines` | `IMPLEMENTED BUT DEFECTIVE` | `CRITICAL` | DB uses `NUMERIC(12,2)` on invoices/expenses, but Python uses `float` and JEs store untyped `JSONB`. |
| Automated Accounting Test Coverage | `MISSING` | `CRITICAL` | `0` automated tests in `/srv/eemp/app`. |
| Inventory, Manufacturing, POS, Warehouse, Payroll | `NOT APPLICABLE` | `LOW` | Outside EEMP's marketing SaaS product domain. |
