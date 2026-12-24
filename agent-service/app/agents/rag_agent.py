"""RAG Agent — Financial question answering via Tool Calling.

Uses Gemini Function Calling to autonomously decide which Spring Boot
report APIs to query.  The model chooses tools like get_profit_and_loss,
get_balance_sheet, etc. based on the user's question, then synthesizes
the results into a natural language answer.

This replaces the previous hardcoded query-planning approach with a
fully autonomous tool-calling loop.
"""

from __future__ import annotations

import logging
from typing import Any

from langchain_core.messages import AIMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI

from app.config import settings
from app.utils.llm import get_resilient_model
from app.models.state import AgentState
from app.tools.accounting_tools import RAG_TOOLS
from app.tools.tool_executor import run_agent_with_tools
from app.utils.message_trimmer import prepare_messages_for_llm

logger = logging.getLogger(__name__)

RAG_SYSTEM_PROMPT = """\
You are a Financial RAG Agent for an accounting system. You answer
questions about the user's financial data by querying existing reports.

You have access to many tools. USE THEM to gather the data you need
before answering. Do NOT guess or make up numbers.

Available tools include:
- get_profit_and_loss(start_date, end_date) — revenue, expenses, net profit
- get_balance_sheet(as_of_date) — assets, liabilities, equity (defaults to {today} if no date given)
- get_expense_analysis(year) — expense breakdown by account
- get_accounts_receivable_aging() — outstanding invoices by age and total owed per customer (sorted highest first)
- get_accounts_payable_aging() — outstanding bills by age
- list_all_invoices() — all invoices with status and amounts
- list_all_bills() — all bills with status and amounts
- get_bills_by_supplier(supplier_name) — bills & exact spending/paid totals for a supplier
- get_supplier_spending_summary(year, start_date, end_date) — total spending ranked per supplier (any week/month/year)
- get_invoices_by_customer(customer_name) — invoices & exact billing/paid totals for a customer
- get_monthly_revenue_summary(year) — monthly sales revenue totals & highest-revenue month
- list_all_customers() — all customers
- list_all_suppliers() — all suppliers
- get_chart_of_accounts() — the full COA tree

Strategy:
1. Read the user's question carefully.
2. Decide which tool(s) to call to get the required data.
3. Call the tools.
4. Analyse the returned data.
5. Provide a clear, well-formatted answer with specific dollar amounts,
   percentages, and trends. Structure your reply cleanly with markdown:
   use `#` or `##` headings, bullet points for key metrics, markdown tables
   for breakdowns, and a `>` blockquote for your key takeaway/insight.

For questions about current cash or bank balance, call get_balance_sheet(as_of_date="{today}").
If the question requires comparing multiple time periods, call the same
tool with different date ranges.

Unsupported Data / Missing Endpoints:
If none of your available tools can retrieve the specific data the user is asking for
(or if a tool returns an error / empty data for that request), do NOT substitute
unrelated data or make anything up. Clearly tell the user that you cannot retrieve
that data because the system does not have an endpoint/tool for it, and state what
information is available instead.

Today's date is {today}. Use this for default date calculations.
"""


def _get_model():
    return get_resilient_model(temperature=0.1)


async def rag_agent(state: AgentState) -> dict[str, Any]:
    """
    Answer financial questions using autonomous tool calling.

    The model decides which tools to call, executes them, and
    synthesises the results into a clear natural language answer.
    """
    model = _get_model()
    token = state["auth_token"]
    company_id = state["company_id"]

    from datetime import date
    today = date.today().isoformat()
    system_prompt = RAG_SYSTEM_PROMPT.replace("{today}", today)

    messages = prepare_messages_for_llm(
        system_prompt=system_prompt,
        state_messages=state["messages"],
        conversation_summary=state.get("conversation_summary"),
    )

    # Run the tool-calling loop — the model autonomously decides
    # which reports to query and synthesises the final answer
    final_response, updated_messages = await run_agent_with_tools(
        model=model,
        tools=RAG_TOOLS,
        messages=messages,
        token=token,
        company_id=company_id,
        model_factory=_get_model,
    )

    # Count how many tools were called for metadata
    tool_calls_made = sum(
        1 for m in updated_messages
        if hasattr(m, "tool_calls") and m.tool_calls
    )
    chart_payload = _build_chart_from_tool_messages(updated_messages)

    metadata = {
        **(state.get("response_metadata") or {}),
        "tools_used": ["rag_agent"],
        "tool_calls_made": tool_calls_made,
    }
    if chart_payload:
        metadata["chart"] = chart_payload

    return {
        "final_response": final_response,
        "messages": [AIMessage(content=final_response)],
        "response_metadata": metadata,
    }


def _build_chart_from_tool_messages(messages: list[Any]) -> dict[str, Any] | None:
    """Derive a Recharts-compatible chart payload directly from tool outputs (0 LLM tokens)."""
    import json
    from langchain_core.messages import ToolMessage

    tool_outputs: list[tuple[str, dict[str, Any]]] = []
    for m in messages:
        if isinstance(m, ToolMessage) and isinstance(m.content, str):
            try:
                parsed = json.loads(m.content)
                if isinstance(parsed, dict) and "error" not in parsed:
                    tool_outputs.append((getattr(m, "name", "") or "", parsed))
            except Exception:
                continue

    for name, data in reversed(tool_outputs):
        if name == "get_monthly_revenue_summary":
            rows = data.get("monthly_breakdown") or []
            if rows:
                return {
                    "type": "bar",
                    "title": f"Monthly Revenue ({data.get('year', '')})".strip(),
                    "xKey": "month",
                    "series": [{"key": "total_revenue", "label": "Revenue", "color": "#0F766E"}],
                    "data": [{"month": r.get("month"), "total_revenue": float(r.get("total_revenue") or 0)} for r in rows],
                }

        if name == "get_supplier_spending_summary":
            ranked = (data.get("suppliers_ranked_descending") or [])[:6]
            if ranked:
                return {
                    "type": "bar",
                    "title": "Top Suppliers by Spending",
                    "xKey": "supplier",
                    "series": [
                        {"key": "total_paid", "label": "Paid", "color": "#0F766E"},
                        {"key": "total_outstanding", "label": "Outstanding", "color": "#F59E0B"},
                    ],
                    "data": [
                        {
                            "supplier": (r.get("supplier") or "Unknown")[:18],
                            "total_paid": float(r.get("total_paid") or 0),
                            "total_outstanding": float(r.get("total_outstanding") or 0),
                        }
                        for r in ranked
                    ],
                }

        if name in ("get_accounts_receivable_aging", "get_accounts_payable_aging"):
            buckets = data.get("buckets") or []
            if buckets:
                is_ar = name == "get_accounts_receivable_aging"
                return {
                    "type": "bar",
                    "title": "A/R Aging Breakdown" if is_ar else "A/P Aging Breakdown",
                    "xKey": "bucket",
                    "series": [{"key": "amount", "label": "Outstanding", "color": "#0F766E" if is_ar else "#F59E0B"}],
                    "data": [{"bucket": b.get("name"), "amount": float(b.get("amount") or 0)} for b in buckets],
                }

        if name == "get_expense_analysis":
            categories = (data.get("expenseByCategory") or data.get("categories") or [])[:6]
            if isinstance(categories, list) and categories:
                return {
                    "type": "bar",
                    "title": f"Expense Breakdown ({data.get('year', '')})".strip(),
                    "xKey": "category",
                    "series": [{"key": "amount", "label": "Expenses", "color": "#F59E0B"}],
                    "data": [
                        {
                            "category": (c.get("accountName") or c.get("name") or "Expense")[:18],
                            "amount": float(c.get("balance") or c.get("amount") or c.get("total") or 0),
                        }
                        for c in categories
                    ],
                }

        if name == "get_profit_and_loss":
            rev = float(data.get("totalRevenue") or 0)
            exp = float(data.get("totalExpenses") or 0)
            net = float(data.get("netIncome") or (rev - exp))
            if rev or exp:
                return {
                    "type": "bar",
                    "title": "Profit & Loss Summary",
                    "xKey": "metric",
                    "series": [{"key": "amount", "label": "Amount", "color": "#0F766E"}],
                    "data": [
                        {"metric": "Revenue", "amount": rev},
                        {"metric": "Expenses", "amount": exp},
                        {"metric": "Net Profit", "amount": net},
                    ],
                }

    return None
