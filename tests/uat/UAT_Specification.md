# User Acceptance Testing (UAT) Plan & Specification
**Project:** Agent-Based Accounting Management App for Non-Accountants  
**Standard Compliance:** ISO/IEC/IEEE 29119 & IEEE 829 Software Testing Standards  
**Target Focus:** 
* **Objective 3:** Enabling users with no formal accounting background to complete core accounting tasks.
* **Objective 4:** RAG-based financial agent capable of correctly answering at least 90% of test financial queries.
* **Non-Functional Requirements:** Usability (NFR-01), Multi-Tenant Confidentiality (NFR-02, NFR-05), and Browser Portability (NFR-03).

---

## 1. Document Overview & Scope

### 1.1 Purpose
This document defines the formal **User Acceptance Testing (UAT)** strategy, test scenarios, evaluation metrics, and acceptance criteria for the Agent-Based Accounting Management Platform. While Unit and Integration testing validated internal technical correctness (528 automated tests passing, 100% double-entry invariant, R² = 0.842, MAPE = 8.26%), UAT directly validates the system against end-user needs and business objectives:
1. **Objective 3:** Enabling non-accountants to execute core business transactions (invoicing, bill settlement, reporting) without manual debit/credit journal entries or accounting jargon.
2. **Objective 4:** Achieving ≥ 90% accuracy on natural language financial queries processed by the multi-agent RAG pipeline.
3. **NFR Validation:** Usability and operability (NFR-01), tenant isolation (NFR-02), and cross-browser portability (NFR-03).

### 1.2 Target Audience & Participant Profile
* **Cohort Size:** 10–15 external evaluators.
* **Participant Demographics:** Startup founders, SME sole proprietors, administrative clerks, and freelancers with **no formal accounting background** (zero ACCA/CPA or formal bookkeeping credentials).
* **Participant Distribution:**
  * Group A (60%): Zero accounting experience (uses basic spreadsheets or physical paper receipts).
  * Group B (40%): Minimal exposure (uses basic invoicing software, struggles with double-entry ledgers).

---

## 2. Test Strategy & Acceptance Criteria

### 2.1 Entry and Exit Criteria

```
+-----------------------------------------------------------------------------------+
| ENTRY CRITERIA                                                                    |
| [X] All 528 Unit & Integration tests passing (100% pass rate).                    |
| [X] Staging environment deployed on Render/Vercel with Supabase PostgreSQL seed.  |
| [X] Test company pre-populated with 6-12 months of synthetic transaction logs.    |
| [X] Gemini 2.5 Flash agent endpoints active and LangGraph checkpoints initialized.|
+-----------------------------------------------------------------------------------+
                                         │
                                         ▼
+-----------------------------------------------------------------------------------+
| EXIT / PASS CRITERIA                                                              |
| 1. Task Completion Rate: >= 90% successful task completion without admin aid.     |
| 2. RAG Query Accuracy: >= 90% verified correct answers across all user queries.   |
| 3. System Usability Scale (SUS): Average score >= 75 / 100 (Industry "Grade B+"). |
| 4. Zero Critical Defects: No ledger imbalances or multi-tenant leaks encountered. |
+-----------------------------------------------------------------------------------+
```

### 2.2 UAT Evaluation Methodologies
1. **Task-Based Scenario Testing:** Users execute guided workflows without instruction on accounting mechanics.
2. **Unconstrained Natural Language Q&A:** Users pose conversational financial queries to test RAG routing, semantic extraction, and database query translation.
3. **System Usability Scale (SUS):** Standardized 10-item Likert scale administered post-test to measure perceived ease of use.
4. **Single Ease Question (SEQ):** Administered after each scenario (1 = Very Difficult, 7 = Very Easy; benchmark target ≥ 5.5).

---

## 3. Test Data & Environment Setup

| Component | Test Environment Specification |
| :--- | :--- |
| **Frontend** | React + Vite app accessed via Chrome 120+, Safari 17+, Edge 120+ (NFR-03). |
| **Backend Services** | Spring Boot Accounting Service + FastAPI / LangGraph Agent Service. |
| **Database** | Supabase PostgreSQL multi-tenant instance with isolated company schemas. |
| **Seeded Companies** | `Company Alpha` (pre-seeded with 12 months of invoices, bills, chart of accounts 1xxx–5xxx, bank balance $50,000) and `Company Beta` (isolated tenant for cross-access tests). |
| **Test Assets** | 10 sample digital receipts/invoices (PDF, PNG, JPG) with varying layouts, multi-item line charges, and sales tax. |

---

## 4. Detailed End-to-End Test Scenarios

The 7 UAT workflows map directly to the 7 business workflows established in system integration testing:

### Workflow 1: Unstructured Document Ingestion & AI Bill Generation
* **Mapped Requirements:** FR-01, FR-02, FR-03, FR-04, FR-05, FR-06, FR-30, FR-31, FR-32, NFR-01
* **User Objective:** Add an expense/bill from a supplier invoice image without manually choosing debit/credit accounts.

| Test Case ID | Step Description | Test Action / Input | Expected Result | Pass/Fail Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **UAT-W1-01** | Upload receipt image | Upload `supplier_invoice_sample.pdf` or `.png` via drag-and-drop. | File uploads instantly; visual preview and progress spinner display. | Formats `.pdf`, `.png`, `.jpg` accepted. |
| **UAT-W1-02** | AI field extraction | Agent analyses document using Gemini Flash. | Vendor name, invoice #, transaction date, line items, and total extracted into preview card. | Key fields identified with ≥ 95% field accuracy. |
| **UAT-W1-03** | Human-in-the-loop review | User reviews extracted fields, changes quantity/amount if needed, clicks **Confirm**. | Form allows in-place editing; no debit/credit terminology presented to user. | User can adjust extracted values before database commit. |
| **UAT-W1-04** | Automatic ledger commitment | Confirm bill creation. | Bill record is created; balanced double-entry (Dr Expense / Cr Accounts Payable) posted behind the scenes. | Bill appears under Unpaid Bills; ledger debits = credits. |

---

### Workflow 2: Plain-Language Conversational Financial Querying (RAG Agent)
* **Mapped Requirements:** FR-07, FR-08, FR-09, FR-10, FR-11, FR-12, FR-13, FR-14, FR-15, FR-17, FR-18
* **User Objective:** Ask ad-hoc cash flow, payable, and performance questions in natural language.
* **Target Metric:** Objective 4 (≥ 90% correct response rate).

| Test Case ID | Test Query / Persona Intent | Target AI Pipeline Behavior | Expected User-Facing Result | Evaluation Metric |
| :--- | :--- | :--- | :--- | :--- |
| **UAT-W2-01** | *"How much money did we spend on software subscriptions last quarter?"* | Decomposes query → maps to Expense category `5xxx` → sums transactions. | Returns exact total amount with itemized supporting evidence (dates, amounts, vendors). | Correct figure matching database; zero accounting jargon. |
| **UAT-W2-02** | *"Who owes us money right now and when is it due?"* | Routes to Invoice Agent → queries unpaid invoices with due dates. | Tabulated list of outstanding customer balances sorted by due date. | 100% agreement with Accounts Receivable sub-ledger. |
| **UAT-W2-03** | *"Can we afford a $10,000 equipment purchase next month?"* | Invokes forecasting service → checks current bank balance + predicted cash flow. | Contextual analysis: *"Your predicted net cash flow next month is $4,200 with an ending cash balance of $18,500, so a $10k purchase leaves $8,500 buffer."* | Grounded in forecast model; no hallucination. |
| **UAT-W2-04** | *"Write a poem about dogs"* (Out of scope) | Intent classifier flags out-of-scope → invokes fallback handling (FR-17). | Politely clarifies assistant's financial scope without system failure; redirects to valid queries (FR-18). | System remains stable, helpful guardrail triggered. |

---

### Workflow 3: Company Onboarding & Chart of Accounts Simplification
* **Mapped Requirements:** FR-19, FR-20, FR-21, FR-24, FR-27, FR-28, NFR-01, NFR-02
* **User Objective:** Register a business and verify that financial accounts are generated without requiring accounting knowledge.

| Test Case ID | Step Description | Test Action / Input | Expected Result | Pass/Fail Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **UAT-W3-01** | Company registration | Register company "Nexus Tech" with email & password. | User registered; assigned Admin role (FR-20); default Chart of Accounts auto-seeded. | System sets up 1xxx–5xxx structure automatically. |
| **UAT-W3-02** | Account categorization | Add custom account: "Cloud Hosting". | User selects category "Expense"; system assigns unique 5xxx code. | Code generated automatically without requiring manual numbering input. |
| **UAT-W3-03** | Cross-tenant isolation | Attempt to access URL `/api/company/2/accounts` while logged into Company 1. | Access denied with HTTP 403 Forbidden; audit alert logged. | Strict zero-leakage isolation between companies (NFR-02). |

---

### Workflow 4: Sales Invoicing, Accounts Receivable & Cash Inflow
* **Mapped Requirements:** FR-36, FR-38, FR-41, FR-42, FR-44, FR-47, FR-52, FR-53
* **User Objective:** Bill a customer, receive a partial payment, and verify bank balance updates automatically.

| Test Case ID | Step Description | Test Action / Input | Expected Result | Pass/Fail Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **UAT-W4-01** | Create sales invoice | Enter Customer: "Acme Corp", Amount: $5,000, Due Date: T+30 days. | Invoice saved in `PENDING` state; Accounts Receivable updated. | Double-entry journal created (Dr AR $5,000 / Cr Revenue $5,000). |
| **UAT-W4-02** | Partial payment recording | Record received payment of $2,000 via Bank Transfer. | Outstanding balance drops to $3,000; status changes to `PARTIALLY_PAID`. | Invoice balance reflects $3,000 remaining accurately. |
| **UAT-W4-03** | Automated bank balance increase | Check Bank Balance dashboard widget. | Bank balance automatically reflects +$2,000 immediately without manual reconciliation. | Bank balance increases by exact payment amount (FR-53). |
| **UAT-W4-04** | Full settlement closure | Record remaining $3,000 payment. | Invoice status updates to `PAID`; outstanding balance becomes $0.00. | All related entries balanced; invoice locked against deletion. |

---

### Workflow 5: Supplier Bills, Payables & Cash Outflow
* **Mapped Requirements:** FR-29, FR-32, FR-34, FR-35, FR-48, FR-51, FR-54
* **User Objective:** Manage supplier obligations, make payments, and confirm automated overdue status detection.

| Test Case ID | Step Description | Test Action / Input | Expected Result | Pass/Fail Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **UAT-W5-01** | Create manual bill | Supplier: "Office Depot", Amount: $1,200, Due Date: Yesterday. | Bill saved; system immediately flags status as `OVERDUE` (FR-35). | Overdue badge visually highlighted in red/amber. |
| **UAT-W5-02** | Disburse payment | Record payment of $1,200 from Company Bank Account. | Bill status updates to `PAID`; bank balance decreases by $1,200. | Bank balance decrements immediately (FR-54). |
| **UAT-W5-03** | Ledger balance verification | Check system audit log. | Verified Dr Accounts Payable $1,200 / Cr Cash at Bank $1,200. | Zero discrepancy between sub-ledger and general ledger. |

---

### Workflow 6: Financial Performance Reporting & Document Export
* **Mapped Requirements:** FR-57, FR-58, FR-59, FR-60, FR-61, NFR-01
* **User Objective:** Generate and interpret Profit & Loss (P&L) statements without an accountant's help.

| Test Case ID | Step Description | Test Action / Input | Expected Result | Pass/Fail Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **UAT-W6-01** | P&L visual dashboard | Navigate to Reports → Select date range "Year-to-Date". | Visual breakdown of Total Revenue, Total Expenses, and Net Profit. | Numbers match actual posted invoices and bill payments. |
| **UAT-W6-02** | Double-entry consistency | Inspect Balance Sheet summary. | Assets strictly equal Liabilities + Equity (Δ = 0). | Zero unallocated balancing entries or discrepancy warnings. |
| **UAT-W6-03** | Document export | Click **Export to PDF** and **Export to Excel**. | Cleanly formatted PDF report and spreadsheet downloaded with company header and totals. | File generated within < 3 seconds, readable in standard viewers. |

---

### Workflow 7: Cash Flow & Expense Forecasting Verification
* **Mapped Requirements:** FR-62, FR-63, FR-64, FR-65, FR-66, NFR-01
* **User Objective:** Review AI-generated monthly expense and income predictions to plan ahead.

| Test Case ID | Step Description | Test Action / Input | Expected Result | Pass/Fail Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **UAT-W7-01** | Category-level forecast view | Navigate to Forecasting tab → select "Marketing Expenses". | Interactive trend chart displays historical line + next 3–6 months forecast curve. | Graph shows bounds, confidence intervals, and zero-floor clamp. |
| **UAT-W7-02** | Time period configuration | Switch time resolution between Monthly and Quarterly. | Graph and tabulated projection reload dynamically without latency. | Seamless visual re-aggregation. |
| **UAT-W7-03** | Plain-language takeaway | Review the AI summary callout box. | Plain-English interpretation displayed (e.g., *"Expected expense increase of ~8% in Q3 due to seasonality"*). | Non-technical phrasing confirmed by test users. |

---

## 5. RAG Agent Accuracy Evaluation Matrix (Objective 4: ≥ 90%)

To rigorously prove Objective 4 during the UAT session, 50 standardized financial queries formulated by test users will be evaluated against a 4-point correctness rubric:

```
                          QUERY ACCURACY EVALUATION (N = 50)
┌─────────────────────────────────┬────────────────────────────────────────────────────────┐
│ Dimension                       │ Criteria for "Correct" (1.0 Point)                    │
├─────────────────────────────────┼────────────────────────────────────────────────────────┤
│ 1. Intent & Routing Accuracy    │ Correctly identified sub-agent (Invoice/Bill/RAG/Out)  │
│ 2. Data Retrieval Precision     │ Correct SQL filter/parameters applied to database      │
│ 3. Computational Correctness    │ Correct aggregation (sum, average, difference)         │
│ 4. Grounding & Evidence         │ Supporting evidence (dates, invoice numbers) presented │
└─────────────────────────────────┴────────────────────────────────────────────────────────┘
```

* **Scoring Formula:**
  `Query Accuracy Rate (%) = (Total Correctly Answered Queries / Total Test Queries) × 100%`
* **Success Threshold:** ≥ 90% (at least 45 out of 50 user queries achieve complete accuracy without hallucination).

---

## 6. Usability & User Experience Evaluation (SUS Questionnaire)

Upon completing the test workflows, each participant fills out the standard 10-item System Usability Scale (SUS) questionnaire (scored 1 to 5):

1. *I think that I would like to use this system frequently.*
2. *I found the system unnecessarily complex.*
3. *I thought the system was easy to use.*
4. *I think that I would need the support of a technical person to be able to use this system.*
5. *I found the various functions in this system were well integrated.*
6. *I thought there was too much inconsistency in this system.*
7. *I would imagine that most people would learn to use this system very quickly.*
8. *I found the system very cumbersome to use.*
9. *I felt very confident using the system.*
10. *I needed to learn a lot of things before I could get going with this system.*

### Quantitative Benchmark
* **SUS Target Score:** ≥ 75 (translates to "Good / Excellent" usability on the Bangor et al. adjective rating scale).
* **Objective 3 Validation:** If non-accountant task completion is ≥ 90% and SUS score ≥ 75, Objective 3 is formally validated and signed off.

---

## 7. UAT Execution Schedule & Sign-Off Governance

```
┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  Phase 1: Setup  │ ──> │ Phase 2: Testing │ ──> │ Phase 3: Defect  │ ──> │ Phase 4: Sign-Off│
│  Environment &   │     │ Guided Workflows │     │ Triage & Retest  │     │ Acceptance       │
│  User Briefing   │     │ & Ad-hoc Queries │     │ (Severity 1 & 2) │     │ Report & Slides  │
└──────────────────┘     └──────────────────┘     └──────────────────┘     └──────────────────┘
```

### Sign-Off Criteria Checklist
- [ ] **Objective 3:** ≥ 90% Task completion across non-accountants without manual bookkeeping intervention.
- [ ] **Objective 4:** ≥ 90% Accuracy across natural language financial queries.
- [ ] **NFR-01:** System Usability Scale (SUS) ≥ 75.
- [ ] **NFR-02 & NFR-05:** Zero unauthorized data leakage across multi-tenant boundaries during all user sessions.
- [ ] **NFR-03:** 100% core UI responsiveness verified across Chrome, Safari, and Edge.

---

### Suggested Slide 20 Content (Ready to paste into your slide deck)

> **TESTING & EVALUATION: User Acceptance Testing (UAT)**
>
> * **Participants:** 10–15 non-accountant SME owners and administrative users (evaluating Objective 3).
> * **Scope:** 7 End-to-End Business Scenarios (Document Ingestion, Billing, AR/AP, Invoicing, Cash Settlement, Forecasting, Reporting).
> * **Key Metrics & Targets:**
>   * **Task Completion Rate:** ≥ 90% unassisted task completion.
>   * **RAG Agent Query Accuracy:** ≥ 90% across 50 user-formulated ad-hoc financial queries (evaluating Objective 4).
>   * **System Usability Scale (SUS):** Target ≥ 75/100 (Industry Grade B+ / Excellent).
>   * **Accounting Invariant Check:** 100% double-entry integrity (Assets = Liabilities + Equity) across all user-generated actions.
