# 09 — Accounting Standards Compliance (IAS / IFRS)

**Audit Date:** 2026-12-20  
**Scope:** Assessment of EEMP's actual accounting implementation against the 14 IAS/IFRS standards specified in Domain O of [Comprehensive Accounting System Audit.md](../legacy-firebase/Comprehensive%20Accounting%20System%20Audit.md). Existence of a UI label or seeded COA row is **not** treated as compliance.

---

## 1. IAS / IFRS Compliance & Applicability Matrix

| Standard | Subject | Applicability to EEMP | Audit Status | Severity | Proven Implementation / Gap & Specialist Review Notes |
| :--- | :--- | :---: | :--- | :---: | :--- |
| **IAS 1** | Presentation of Financial Statements | **Applicable** | `PARTIALLY IMPLEMENTED` | `HIGH` | Only client-side P&L & Trial Balance exist (`AccountingSystemHub.tsx:840-975`), subject to `LIMIT 300` truncation (`eemp_api.py:3150`). Missing **Balance Sheet**, **Statement of Changes in Equity**, **Notes**, and comparative periods. |
| **IAS 7** | Statement of Cash Flows | **Applicable** | `MISSING` | `HIGH` | No direct or indirect Cash Flow Statement categorizing Operating, Investing, and Financing cash movements. |
| **IAS 8** | Accounting Policies, Changes in Estimates & Errors | **Applicable** | `MISSING` | `MEDIUM` | No formal accounting policy configuration, no prior-period error restatement workflow, and no linked reversal JEs (`reversed_entry_id`). |
| **IAS 10** | Events After the Reporting Period | **Applicable** | `MISSING` | `HIGH` | Absence of `accounting_periods` and period locking (`DEF-06`) prevents enforcing a reporting cutoff date or distinguishing adjusting vs. non-adjusting post-period events. |
| **IAS 12** | Income Taxes | **Conditionally Applicable** | `MISSING` | `MEDIUM` | Output VAT (`2100`) is captured on sales invoices (`L3262`), but no corporate income tax accrual or deferred tax tracking exists. *Requires CPA review if statutory corporate tax filing is managed inside EEMP.* |
| **IAS 21** | Effects of Changes in Foreign Exchange Rates | **Applicable** (Multi-currency MENA/GCC) | `MISSING` | `HIGH` | `CURRENCY_RATES` (`landingDefaults.ts:200`) is a hardcoded frontend display multiplier. Ledger postings are USD-only; no historical transaction FX rates, closing-rate translation, or realized/unrealized FX gain/loss accounts. |
| **IAS 37** | Provisions, Contingent Liabilities & Assets | **Conditionally Applicable** | `MISSING` | `LOW` | No provision accounts, accrual templates, or disclosure notes. *Specialist CPA review needed only for statutory financial statements.* |
| **IFRS 9** | Financial Instruments (AR / ECL) | **Applicable** (Trade Receivables) | `MISSING` | `MEDIUM` | `1100` AR tracks invoice balances, but no AR aging, Expected Credit Loss (ECL) allowance account, or bad-debt write-off workflow exists. |
| **IFRS 15** | Revenue from Contracts with Customers | **Applicable** (SaaS & Retainers) | `IMPLEMENTED BUT DEFECTIVE` | `HIGH` | **Key Finding:** Account `2200` (`Deferred SaaS Subscription Revenue`) is seeded in `DEFAULT_CHART_OF_ACCOUNTS` (`eemp_api.py:2858`), yet `commerce_create_invoice` (`L3250-3258`) bypasses `2200` and recognizes 100% of SaaS invoices immediately into `4010` on issue date — violating over-time recognition for multi-month/annual subscriptions. |
| **IAS 2** | Inventories | `NOT APPLICABLE` | `NOT APPLICABLE` | `LOW` | Digital marketing SaaS/agency platform with zero physical inventory or warehouse operations. |
| **IAS 16** | Property, Plant & Equipment | `NOT APPLICABLE` | `NOT APPLICABLE` | `LOW` | Out of scope for EEMP's SaaS/agency workspace (optional only if an agency elects to track internal office hardware inside EEMP). |
| **IAS 19** | Employee Benefits | `NOT APPLICABLE` | `NOT APPLICABLE` | `LOW` | EEMP does not include an HR/Payroll module; freelance/agency contractors are recorded directly as expenses (`5030`). |
| **IAS 36** | Impairment of Assets | `NOT APPLICABLE` | `NOT APPLICABLE` | `LOW` | No capitalized PPE, intangible assets, or goodwill register in EEMP. |
| **IFRS 16** | Leases | `NOT APPLICABLE` | `NOT APPLICABLE` | `LOW` | Out of scope for EEMP's SaaS/marketing agency bookkeeping module. |

---

## 2. Priority Standards Remediation Summary
1. **IFRS 15 (Deferred SaaS Revenue via `2200`):** Route multi-month/annual SaaS invoices (`engagementModel === 'saas'`) to `CR 2200` (`Deferred SaaS Subscription Revenue`) with a monthly revenue-recognition schedule (`DR 2200 / CR 4010`).
2. **IAS 1 & IAS 7 (Complete Financial Statements):** Add server-side SQL **Balance Sheet**, **Cash Flow Statement**, and **Statement of Changes in Equity** alongside date-bounded **Trial Balance** and **P&L**.
3. **IAS 8 & IAS 10 (Cutoff & Auditability):** Implement `accounting_periods` locking and explicit reversal JEs (`reversed_entry_id`) so reporting cutoffs and error corrections are auditable.
4. **IAS 21 (Foreign Exchange):** Persist transaction currency + locked transaction-date FX rate on `accounting_invoices`, `accounting_expenses`, and `accounting_journal_lines`, and post realized FX gain/loss on settlement.
