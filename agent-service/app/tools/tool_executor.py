"""Tool Executor — runs the Gemini ↔ Tool call loop.

Provides `run_agent_with_tools()`, a reusable async function that:
1. Sends messages to a model that has tools bound via `model.bind_tools()`.
2. If the model responds with tool calls → executes them → feeds results back.
3. Repeats until the model produces a final text response or hits max iterations.

Auth credentials (token, company_id) are injected into every tool call so
the @tool definitions themselves don't need to know about auth.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from langchain_core.messages import AIMessage, ToolMessage

from app.clients import spring_boot_client
from app.utils.llm_retry import invoke_with_retry

logger = logging.getLogger(__name__)

# Maximum tool-call iterations to prevent infinite loops
MAX_TOOL_ITERATIONS = 5


def extract_text_content(content) -> str:
    """Extract plain text from model response content.

    Gemini can return content as:
    - A plain string: "Hello world"
    - A list of parts: [{'type': 'text', 'text': 'Hello', 'extras': {...}}]

    This function normalises both to a plain string and filters out
    duplicate consecutive text blocks before joining.
    """
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        text_parts = []
        for part in content:
            text = ""
            if isinstance(part, dict):
                text = part.get("text", "")
            elif isinstance(part, str):
                text = part
            if text and (not text_parts or text_parts[-1].strip() != text.strip()):
                text_parts.append(text)
        return "\n".join(text_parts)
    return str(content) if content else ""


# ── Tool Execution Dispatch ───────────────────────────────────────────────────

async def _execute_tool(
    tool_name: str,
    tool_args: dict[str, Any],
    token: str,
    company_id: int,
) -> str:
    """
    Execute a single tool call by dispatching to the appropriate
    spring_boot_client method. Returns a JSON string of the result.
    """
    try:
        result: Any = None

        # ── Customer tools ────────────────────────────────────
        if tool_name == "search_customers":
            query = tool_args.get("query", "").lower()
            customers = await spring_boot_client.list_customers(token, company_id)
            result = [
                c for c in customers
                if query in c.get("name", "").lower() or query in str(c.get("phone", "")).lower()
            ]

        elif tool_name == "list_all_customers":
            result = await spring_boot_client.list_customers(token, company_id)
            
        elif tool_name == "create_customer":
            payload = {
                "name": tool_args.get("name"),
                "email": tool_args.get("email", ""),
                "phoneNum": tool_args.get("phone", ""),
                "addr": tool_args.get("address", "")
            }
            result = await spring_boot_client.create_customer(payload, token, company_id)

        # ── Supplier tools ────────────────────────────────────
        elif tool_name == "search_suppliers":
            query = tool_args.get("query", "").lower()
            suppliers = await spring_boot_client.list_suppliers(token, company_id)
            result = [s for s in suppliers if query in s.get("name", "").lower()]

        elif tool_name == "list_all_suppliers":
            result = await spring_boot_client.list_suppliers(token, company_id)
            
        elif tool_name == "create_supplier":
            payload = {
                "name": tool_args.get("name"),
                "email": tool_args.get("email", ""),
                "phoneNum": tool_args.get("phone", ""),
                "addr": tool_args.get("address", "")
            }
            result = await spring_boot_client.create_supplier(payload, token, company_id)

        # ── Invoice tools ─────────────────────────────────────
        elif tool_name == "list_all_invoices":
            result = await spring_boot_client.list_invoices(token, company_id)

        elif tool_name == "get_invoice_details":
            inv_id = tool_args.get("invoice_id")
            result = await spring_boot_client.get_invoice(int(inv_id), token, company_id)

        # ── Bill tools ────────────────────────────────────────
        elif tool_name == "list_all_bills":
            result = await spring_boot_client.list_bills(token, company_id)

        elif tool_name == "get_bill_details":
            bill_id = tool_args.get("bill_id")
            result = await spring_boot_client.get_bill(int(bill_id), token, company_id)

        elif tool_name == "get_bills_by_supplier":
            query = (tool_args.get("supplier_name") or "").strip().lower()
            bills = await spring_boot_client.list_bills(token, company_id)
            matched = [
                b for b in bills
                if query in ((b.get("supplier") or {}).get("name") or "").lower()
            ]
            total_billed = round(sum(float(b.get("totalAmt") or 0) for b in matched), 2)
            total_outstanding = round(sum(float(b.get("balance") or 0) for b in matched), 2)
            total_paid = round(total_billed - total_outstanding, 2)
            result = {
                "supplier_query": tool_args.get("supplier_name"),
                "bill_count": len(matched),
                "total_billed": total_billed,
                "total_paid": total_paid,
                "total_outstanding": total_outstanding,
                "bills": [
                    {
                        "docNumber": b.get("docNumber"),
                        "txnDate": b.get("txnDate"),
                        "dueDate": b.get("dueDate"),
                        "supplier": (b.get("supplier") or {}).get("name"),
                        "totalAmt": b.get("totalAmt"),
                        "balance": b.get("balance"),
                        "status": b.get("status"),
                    }
                    for b in matched
                ],
            }

        elif tool_name == "get_supplier_spending_summary":
            year = tool_args.get("year")
            start_date = (tool_args.get("start_date") or "").strip() or None
            end_date = (tool_args.get("end_date") or "").strip() or None
            year_prefix = f"{int(year)}-" if year and not (start_date or end_date) else None
            bills = await spring_boot_client.list_bills(token, company_id)
            by_sup: dict[str, dict[str, Any]] = {}
            for b in bills:
                txn_date = str(b.get("txnDate") or "")
                if year_prefix and not txn_date.startswith(year_prefix):
                    continue
                if start_date and txn_date < start_date:
                    continue
                if end_date and txn_date > end_date:
                    continue
                sname = ((b.get("supplier") or {}).get("name")) or "Unknown"
                entry = by_sup.setdefault(sname, {"supplier": sname, "bill_count": 0, "total_billed": 0.0, "total_paid": 0.0, "total_outstanding": 0.0})
                amt = float(b.get("totalAmt") or 0)
                bal = float(b.get("balance") or 0)
                entry["bill_count"] += 1
                entry["total_billed"] = round(entry["total_billed"] + amt, 2)
                entry["total_outstanding"] = round(entry["total_outstanding"] + bal, 2)
                entry["total_paid"] = round(entry["total_billed"] - entry["total_outstanding"], 2)
            ranked = sorted(by_sup.values(), key=lambda x: x["total_billed"], reverse=True)
            result = {
                "year": year,
                "start_date": start_date,
                "end_date": end_date,
                "top_supplier": ranked[0] if ranked else None,
                "suppliers_ranked_descending": ranked,
            }

        elif tool_name == "get_invoices_by_customer":
            query = (tool_args.get("customer_name") or "").strip().lower()
            invoices = await spring_boot_client.list_invoices(token, company_id)
            matched = [
                inv for inv in invoices
                if query in ((inv.get("customer") or {}).get("name") or "").lower()
            ]
            total_invoiced = round(sum(float(inv.get("totalAmt") or 0) for inv in matched), 2)
            total_outstanding = round(sum(float(inv.get("balance") or 0) for inv in matched), 2)
            total_paid = round(total_invoiced - total_outstanding, 2)
            result = {
                "customer_query": tool_args.get("customer_name"),
                "invoice_count": len(matched),
                "total_invoiced": total_invoiced,
                "total_paid": total_paid,
                "total_outstanding": total_outstanding,
                "invoices": [
                    {
                        "docNumber": inv.get("docNumber"),
                        "txnDate": inv.get("txnDate"),
                        "dueDate": inv.get("dueDate"),
                        "customer": (inv.get("customer") or {}).get("name"),
                        "totalAmt": inv.get("totalAmt"),
                        "balance": inv.get("balance"),
                        "status": inv.get("status"),
                    }
                    for inv in matched
                ],
            }

        elif tool_name == "get_monthly_revenue_summary":
            year = int(tool_args.get("year") or 2026)
            year_prefix = f"{year}-"
            invoices = await spring_boot_client.list_invoices(token, company_id)
            by_month: dict[str, dict[str, Any]] = {}
            for inv in invoices:
                txn_date = str(inv.get("txnDate") or "")
                if not txn_date.startswith(year_prefix):
                    continue
                ym = txn_date[:7]
                entry = by_month.setdefault(ym, {"month": ym, "invoice_count": 0, "total_revenue": 0.0})
                entry["invoice_count"] += 1
                entry["total_revenue"] = round(entry["total_revenue"] + float(inv.get("totalAmt") or 0), 2)
            chronological = [by_month[k] for k in sorted(by_month.keys())]
            highest = max(chronological, key=lambda x: x["total_revenue"], default=None)
            result = {
                "year": year,
                "highest_month": highest,
                "monthly_breakdown": chronological,
            }

        # ── Account tools ─────────────────────────────────────
        elif tool_name == "get_chart_of_accounts":
            result = await spring_boot_client.get_account_tree(token, company_id)

        # ── Report tools ──────────────────────────────────────
        elif tool_name == "get_profit_and_loss":
            result = await spring_boot_client.get_profit_loss(
                tool_args.get("start_date", ""),
                tool_args.get("end_date", ""),
                token, company_id,
            )

        elif tool_name == "get_balance_sheet":
            from datetime import date
            as_of = (tool_args.get("as_of_date") or "").strip() or date.today().isoformat()
            result = await spring_boot_client.get_balance_sheet(
                as_of,
                token, company_id,
            )

        elif tool_name == "get_expense_analysis":
            result = await spring_boot_client.get_expense_analysis(
                int(tool_args.get("year", 2025)),
                token, company_id,
            )

        elif tool_name == "get_accounts_receivable_aging":
            result = await spring_boot_client.get_ar_aging(token, company_id)
            if isinstance(result, dict) and isinstance(result.get("buckets"), list):
                totals: dict[str, float] = {}
                for bucket in result["buckets"]:
                    for item in bucket.get("items") or []:
                        name = item.get("name") or "Unknown"
                        totals[name] = round(totals.get(name, 0.0) + float(item.get("amount") or 0.0), 2)
                sorted_totals = [
                    {"customer": k, "total_owed": v}
                    for k, v in sorted(totals.items(), key=lambda kv: kv[1], reverse=True)
                ]
                result = {
                    "highest_customer_owed": sorted_totals[0] if sorted_totals else None,
                    "customer_totals_descending": sorted_totals,
                    **result,
                }

        elif tool_name == "get_accounts_payable_aging":
            result = await spring_boot_client.get_ap_aging(token, company_id)

        else:
            return json.dumps({"error": f"Unknown tool: {tool_name}"})

        # Truncate very large results to avoid blowing up the context window
        text = json.dumps(result, indent=2, default=str)
        if len(text) > 8000:
            text = text[:8000] + "\n... [TRUNCATED — too many results]"
        return text

    except Exception as e:
        logger.warning("Tool %s failed: %s", tool_name, e)
        return json.dumps({"error": str(e)})


# ── Main Loop ─────────────────────────────────────────────────────────────────


async def run_agent_with_tools(
    model,
    tools: list,
    messages: list,
    token: str,
    company_id: int,
    max_iterations: int = MAX_TOOL_ITERATIONS,
    model_factory=None,
) -> tuple[str, list]:
    """
    Run the LLM ↔ tool-call loop.

    Parameters
    ----------
    model : ChatGoogleGenerativeAI
        The base model (NOT yet tool-bound; this function binds tools).
    tools : list
        List of @tool-decorated functions to make available.
    messages : list
        The initial messages to send (system + conversation history).
    token : str
        Auth token for Spring Boot API calls.
    company_id : int
        Company ID for Spring Boot API calls.
    max_iterations : int
        Safety cap on tool-call rounds.
    model_factory : callable, optional
        A function that returns a fresh model (with a new API key).
        Used for key rotation on retry. If None, retries with same model.

    Returns
    -------
    tuple[str, list]
        (final_text_response, updated_messages_list)
    """
    for iteration in range(max_iterations):
        # Use call_factory so each retry gets a fresh model + key
        if model_factory:
            response: AIMessage = await invoke_with_retry(
                call_factory=lambda: model_factory().bind_tools(tools).ainvoke(messages)
            )
        else:
            bound_model = model.bind_tools(tools)
            response: AIMessage = await invoke_with_retry(
                call_factory=lambda: bound_model.ainvoke(messages)
            )
        messages.append(response)
        logger.info("AI Raw Response content: %s", response.content)

        # If no tool calls → the model produced a final text answer
        if not response.tool_calls:
            clean_text = extract_text_content(response.content)
            # Gemini (e.g. gemini-2.5-flash-lite) can occasionally return
            # output_tokens=0 (content='') when tools remain bound after a
            # ToolMessage. Synthesize once without bound tools if we already
            # have tool results; otherwise return directly to preserve fallback.
            if (not clean_text or not clean_text.strip()) and any(
                isinstance(m, ToolMessage) for m in messages
            ):
                logger.warning(
                    "Model returned empty content with bound tools after ToolMessage; synthesizing without tools"
                )
                messages.pop()
                synth_call = (
                    (lambda: model_factory().ainvoke(messages))
                    if model_factory
                    else (lambda: model.ainvoke(messages))
                )
                synth_resp: AIMessage = await invoke_with_retry(call_factory=synth_call)
                synth_text = extract_text_content(synth_resp.content)
                synth_resp.content = synth_text
                messages.append(synth_resp)
                return synth_text, messages

            response.content = clean_text
            logger.info("Tool loop finished after %d iteration(s)", iteration + 1)
            return clean_text, messages

        # Process each tool call
        logger.info(
            "Iteration %d: model requested %d tool call(s): %s",
            iteration + 1,
            len(response.tool_calls),
            [tc["name"] for tc in response.tool_calls],
        )

        for tc in response.tool_calls:
            tool_name = tc["name"]
            tool_args = tc.get("args", {})
            tool_id = tc.get("id", tool_name)

            # Intercept write operations so we don't actually execute them or loop back
            if tool_name in ["create_invoice_action", "create_bill_action"]:
                # Resolve the tool call so the LLM doesn't crash on the next turn with a 400 Bad Request
                messages.append(
                    ToolMessage(content="Action proposed to user for confirmation.", tool_call_id=tool_id)
                )
                action_str = "create" # map to the expected action string in invoice_agent/expense_agent
                return json.dumps({"action": action_str, "data": tool_args}), messages

            result_str = await _execute_tool(tool_name, tool_args, token, company_id)

            # Feed the tool result back to the model
            messages.append(
                ToolMessage(content=result_str, tool_call_id=tool_id)
            )

    # Safety: if we hit max iterations or got empty responses, run one final
    # tool-free synthesis call so the user gets a natural-language answer
    # rather than raw ToolMessage JSON or an empty fallback.
    logger.warning("Tool loop ended without final text (iterations=%d); running synthesis fallback", max_iterations)
    try:
        synth_call = (lambda: model_factory().ainvoke(messages)) if model_factory else (lambda: model.ainvoke(messages))
        synth_resp: AIMessage = await invoke_with_retry(call_factory=synth_call)
        synth_text = extract_text_content(synth_resp.content)
        if synth_text and synth_text.strip():
            synth_resp.content = synth_text
            messages.append(synth_resp)
            return synth_text, messages
    except Exception as e:
        logger.warning("Final synthesis fallback failed: %s", e)

    return "I was unable to complete the request.", messages
