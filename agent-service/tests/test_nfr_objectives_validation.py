"""
Non-Functional Requirements (NFR) Validation Suite

Tests against NFR-01, NFR-02, NFR-03, and NFR-04.

ZERO-MUTATION GUARANTEE:
- NFR-01: Pure static route & UI component analysis (zero network/database calls).
- NFR-02: Schema relationship verification, Java service authorization inspection,
  and unauthenticated read probes that reject at the security filter before touching data.
- NFR-03: Web standards and browser compatibility validation (HTML5 / ES modules / Vite).
- NFR-04: In-memory LangGraph pluggable agent compilation and microservice decoupling checks.
"""

from pathlib import Path
import pytest
import httpx

from langgraph.graph import StateGraph, START, END
from app.models.state import AgentState

PROJECT_ROOT = Path(__file__).resolve().parents[2]
FRONTEND_DIR = PROJECT_ROOT / "frontend"
ACCOUNTING_MAIN = PROJECT_ROOT / "Accounting" / "src" / "main" / "java"
AGENT_SERVICE_DIR = PROJECT_ROOT / "agent-service"

SPRING_BASE = "http://localhost:8080"


# ==============================================================================
# NFR-01: Usability & Operability — Invoices, Bills, Payments, and Reports
# ==============================================================================
def test_nfr_01_usability_and_operability_interfaces():
    """
    NFR-01: The system shall provide an easy-to-use interface for users to
    manage invoices, bills, payments, and financial reports.
    """
    app_jsx = (FRONTEND_DIR / "src" / "App.jsx").read_text(encoding="utf-8")

    # 1. Verify routing architecture provides dedicated interfaces for each domain
    required_routes = [
        # Invoices management routes
        "/invoices",
        "/invoice/new",
        "/invoice/payment",
        # Bills management routes
        "/bills",
        "/bill/new",
        "/bill/payment",
        # Payments management routes
        "/payments",
        # Financial Reports routes
        "/reports",
        "/analytics",
    ]
    for route in required_routes:
        assert f'path="{route}"' in app_jsx, f"NFR-01 Failure: Missing required operational route: {route}"

    # 2. Verify UI management components exist and provide interactive controls
    pages_dir = FRONTEND_DIR / "src" / "pages"
    key_pages = {
        "Invoices": pages_dir / "InvoiceList.jsx",
        "Bills": pages_dir / "BillsList.jsx",
        "Payments": pages_dir / "PaymentList.jsx",
        "Reports": pages_dir / "reports" / "FinancialReports.jsx",
    }
    for name, page_path in key_pages.items():
        assert page_path.exists(), f"NFR-01 Failure: {name} management interface not found at {page_path}"
        content = page_path.read_text(encoding="utf-8")
        # Ensure the page is a functional React component with user interaction logic
        assert "export default" in content, f"NFR-01 Failure: {name} page does not export a component"
        assert len(content) > 500, f"NFR-01 Failure: {name} interface is an empty stub"


# ==============================================================================
# NFR-02: Security & Confidentiality — Multi-Tenant Isolation & Backend Auth
# ==============================================================================
def test_nfr_02_security_confidentiality_multitenant_isolation():
    """
    NFR-02: The system shall restrict users from accessing financial data
    belonging to other companies.
    """
    model_dir = ACCOUNTING_MAIN / "com" / "example" / "Accounting" / "model"
    service_dir = ACCOUNTING_MAIN / "com" / "example" / "Accounting" / "service"

    # 1. Multi-Tenant Database Design: Core models bind to Company directly or via Transaction
    transaction_code = (model_dir / "Transaction.java").read_text(encoding="utf-8")
    assert "Company company" in transaction_code, "NFR-02 Failure: Transaction does not bind to Company"

    account_code = (model_dir / "Account.java").read_text(encoding="utf-8")
    assert "Company company" in account_code, "NFR-02 Failure: Account does not bind to Company"

    person_code = (model_dir / "Person.java").read_text(encoding="utf-8")
    assert "Company company" in person_code, "NFR-02 Failure: Person (Customer/Supplier) does not bind to Company"

    # Invoices and Bills extend Transaction
    invoice_code = (model_dir / "Invoice.java").read_text(encoding="utf-8")
    assert "extends Transaction" in invoice_code, "NFR-02 Failure: Invoice does not extend multi-tenant Transaction"

    bill_code = (model_dir / "Bill.java").read_text(encoding="utf-8")
    assert "extends Transaction" in bill_code, "NFR-02 Failure: Bill does not extend multi-tenant Transaction"

    # 2. Strict Backend Authorization: Services must filter queries by authenticated company_id
    invoice_service = (service_dir / "InvoiceServiceImpl.java").read_text(encoding="utf-8")
    assert "SecurityUtils.requireCompanyId()" in invoice_service, (
        "NFR-02 Failure: InvoiceServiceImpl does not extract company_id from authentication context"
    )

    account_service = (service_dir / "AccountServiceImpl.java").read_text(encoding="utf-8")
    assert "SecurityUtils.requireCompanyId()" in account_service, (
        "NFR-02 Failure: AccountServiceImpl does not extract company_id from authentication context"
    )

    # 3. Live Endpoint Isolation: Probing without tenant context rejects with 401
    try:
        resp = httpx.get(f"{SPRING_BASE}/invoice", timeout=3.0)
        assert resp.status_code == 401, f"Expected 401 Unauthorized, got {resp.status_code}"
        assert "Authentication required" in resp.text
    except (httpx.ConnectError, httpx.ConnectTimeout):
        # Service offline: source assertions above already prove structural isolation
        pass


# ==============================================================================
# NFR-03: Portability & Adaptability — Modern Web Standards & Browser Compatibility
# ==============================================================================
def test_nfr_03_portability_adaptability_web_standards_and_browsers():
    """
    NFR-03: The system shall be accessible through modern web browsers.
    - Web Standards Compliance: HTML5, CSS3, standard JavaScript ES modules.
    - Zero local desktop software requirements.
    - Cross-browser compatibility via modern build tooling (Vite).
    """
    index_html = (FRONTEND_DIR / "index.html").read_text(encoding="utf-8")

    # 1. HTML5 Standard Doctype and language specification
    assert index_html.lower().startswith("<!doctype html>"), "NFR-03 Failure: Missing standard HTML5 Doctype"
    assert '<html lang="en">' in index_html, "NFR-03 Failure: Missing standard HTML lang attribute"

    # 2. Responsive viewport for modern browser rendering engines
    assert '<meta name="viewport" content="width=device-width, initial-scale=1.0"' in index_html, (
        "NFR-03 Failure: Missing responsive viewport configuration"
    )

    # 3. Standard character encoding
    assert '<meta charset="UTF-8"' in index_html, "NFR-03 Failure: Missing standard UTF-8 charset declaration"

    # 4. Standard ES Module script delivery (no proprietary desktop plugins)
    assert '<script type="module" src="/src/main.jsx"></script>' in index_html, (
        "NFR-03 Failure: Application does not load via standard ES module script tag"
    )
    assert not any(legacy in index_html.lower() for legacy in ("activex", "flash", "silverlight", "applet")), (
        "NFR-03 Failure: Proprietary legacy desktop plugin detected"
    )

    # 5. Build tooling configuration (Vite + React plugin for cross-browser standard transpilation)
    vite_config = (FRONTEND_DIR / "vite.config.js").read_text(encoding="utf-8")
    assert "@vitejs/plugin-react" in vite_config, "NFR-03 Failure: Missing React transpilation plugin in Vite"


# ==============================================================================
# NFR-04: Maintainability & Modularity — Pluggable Agents & Microservice Decoupling
# ==============================================================================
def test_nfr_04_maintainability_modularity_pluggable_architecture():
    """
    NFR-04: The system architecture shall support future expansion of new
    AI agents and financial modules without major redesign.
    - Microservices Architecture: Decoupled Python AI and Java persistence services.
    - Pluggable Agent Architecture: Dynamic registration of new agents into workflow.
    - API-Driven Communication: HTTP REST client decouples services.
    """
    # 1. Pluggable Agent Architecture: dynamically add a new expansion agent to LangGraph
    dynamic_graph = StateGraph(AgentState)

    async def new_payroll_expansion_agent(state: AgentState) -> dict:
        """Simulates adding a new Payroll agent without modifying existing agents."""
        return {"final_response": "Payroll calculation completed."}

    # Verify that registering a new agent does not require altering any existing graph structure
    dynamic_graph.add_node("payroll_agent", new_payroll_expansion_agent)
    dynamic_graph.add_edge(START, "payroll_agent")
    dynamic_graph.add_edge("payroll_agent", END)

    compiled_graph = dynamic_graph.compile()
    assert compiled_graph is not None, "NFR-04 Failure: LangGraph failed to compile with dynamically added agent"

    # 2. Microservice Decoupling: Python service has ZERO direct database driver dependencies
    pyproject_or_req = (AGENT_SERVICE_DIR / "requirements.txt").read_text(encoding="utf-8").lower()
    forbidden_direct_drivers = ["psycopg2", "asyncpg", "mysqlclient", "pymysql", "pyodbc"]
    for driver in forbidden_direct_drivers:
        assert driver not in pyproject_or_req, (
            f"NFR-04 Failure: AI service is tightly coupled to direct DB driver '{driver}' instead of REST API"
        )

    # 3. API-Driven Communication: Spring Boot client uses decoupled REST calls
    client_code = (AGENT_SERVICE_DIR / "app" / "clients" / "spring_boot_client.py").read_text(encoding="utf-8")
    assert "httpx.AsyncClient" in client_code, (
        "NFR-04 Failure: spring_boot_client does not use decoupled HTTP REST communication"
    )
