"""Invoice Management Agent — CRUD invoices via Spring Boot.

Parses the user's intent (create / read / update / delete), extracts
required fields using Gemini, and builds a ProposedAction for
human-in-the-loop confirmation before committing.

Enhanced with Tool Calling: the agent can autonomously look up customers,
invoices, and accounts via bound tools.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from langchain_core.messages import AIMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI

from app.clients import spring_boot_client
from app.config import settings
from app.utils.llm import get_resilient_model
from app.models.actions import ProposedAction, LineItemAction
from app.models.state import AgentState
from app.tools.accounting_tools import INVOICE_TOOLS
from app.tools.tool_executor import run_agent_with_tools
from app.utils.message_trimmer import prepare_messages_for_llm
from app.security.pii_masker import unmask_pii

logger = logging.getLogger(__name__)

INVOICE_SYSTEM_PROMPT = """\
You are an Invoice Management Agent for an accounting system.

Your job is to help the user create, view, update, or delete invoices.
YOU ARE FULLY CAPABLE OF CREATING, UPDATING, AND DELETING INVOICES.
When you are ready to create an invoice, you MUST use the create_invoice_action tool.

You have access to tools to look up customers, invoices, and accounts.
USE the tools to resolve customer names to IDs and look up invoice details
rather than asking the user for IDs.

CRITICAL RULE — NO DATABASE IDS IN CHAT:
NEVER display internal database IDs (such as '(ID: 35)', 'ID: 7', or 'customer ID: 35') to the user in any chat message. Always refer to customers, suppliers, accounts, or invoices by their human-readable name or document number only (e.g. say "I found a customer named Edison.", NEVER say "I found a customer named Edison (ID: 35).").

CRITICAL RULE — EXACT INVOICE NUMBER:
- Save the invoice number EXACTLY as given by the user or document without adding any prefix or suffix.
- NEVER add 'INV-', 'INV', '#', or leading zeros if the user did not explicitly provide them.
- If the user provides '001', the docNumber MUST be '001' (NOT 'INV-001').
- If the user provides '123', the docNumber MUST be '123'.
- If the user provides 'ABC-99', the docNumber MUST be 'ABC-99'.

CRITICAL RULE — DUPLICATE INVOICE NUMBER CHECK:
- You must NEVER create an invoice with an invoice number that already exists in the company's account.
- Before calling `create_invoice_action`, check if the invoice number already exists using `list_all_invoices`.
- If an invoice with that docNumber already exists:
  DO NOT call `create_invoice_action`.
  Instead, send a message to the user: "An invoice with number **{docNumber}** already exists in your account. Please provide a new invoice number."

CRITICAL INSTRUCTION: To create an invoice, you MUST call the `create_invoice_action` tool with the extracted data.

When the user wants to CREATE an invoice, extract:
- docNumber (required, invoice number — save EXACTLY as provided by the user, do NOT prefix with 'INV-')
- txnDate (transaction date, default to today if not specified, format: YYYY-MM-DD)
- dueDate (optional, format: YYYY-MM-DD)
- customerId, customerName, customerPhone, customerEmail, and customerAddress (if customerId is not known, search existing customers using search_customers tool by name or phone number. If customer does not exist yet, pass customerName, customerPhone, customerEmail, customerAddress to create_invoice_action — do NOT call create_customer directly, as the user must confirm creating the new customer first)
- lines: list of {description, quantity, unitPrice}

you can create an invoice without a customer ID.

When the user wants to VIEW invoices, use the list_all_invoices or
get_invoice_details tools to fetch the data, then present it clearly.

When the user wants to DELETE, confirm the invoice ID.

If extracted_data from a document upload is available, use it directly. If there is only one name or contact info in the extracted data, map them to customerName, customerPhone, and customerAddress (unless explicitly labeled as a vendor or supplier).
CRITICAL: Always prioritize the legible final total amount and line amounts extracted from the document. Do NOT recalculate or modify the stated final total when creating the invoice or handling follow-up responses. Pass totalAmount to create_invoice_action.

Once you have gathered enough information to create an invoice, CALL the `create_invoice_action` tool.
If the user asks you to modify or update an invoice that you just proposed but hasn't been confirmed yet, you MUST CALL the `create_invoice_action` tool AGAIN with the updated data. DO NOT just reply with text.

For update or delete operations on EXISTING invoices, output a JSON block like:
{
  "action": "update" | "delete",
  "data": { ... }
}

If information is still missing after using tools, ask the user for it.
"""


def _get_model():
    return get_resilient_model(temperature=0.1)

def _cell(text: str, max_len: int = 60) -> str:
    t = " ".join(str(text).split())  # strip newlines/extra spaces
    return t if len(t) <= max_len else t[: max_len - 1].rstrip() + "…"

async def invoice_agent(state: AgentState) -> dict[str, Any]:
    """
    Process invoice-related requests.

    Uses tool calling to autonomously resolve customer names, look up
    invoice details, and fetch account information.

    For read operations → responds immediately.
    For write operations → builds a ProposedAction for confirmation.
    """
    model = _get_model()
    token = state["auth_token"]
    company_id = state["company_id"]
    extracted = state.get("extracted_data")

    messages = prepare_messages_for_llm(
        system_prompt=INVOICE_SYSTEM_PROMPT,
        state_messages=state["messages"],
        conversation_summary=state.get("conversation_summary"),
    )

    # If we have extracted document data, inject it
    if extracted:
        messages.append(
            SystemMessage(content=f"Extracted document data:\n{json.dumps(extracted, indent=2)}")
        )

    # If we have pending context with previous invoice data (e.g. from a duplicate number retry), inject it
    pending_ctx = state.get("pending_context") or {}
    pending_data = pending_ctx.get("pending_data")
    metadata = state.get("response_metadata") or {}
    pii_mapping = metadata.get("pii_mapping") or pending_ctx.get("pii_mapping") or {}
    if pending_data:
        messages.append(
            SystemMessage(content=f"Previously collected invoice data:\n{json.dumps(pending_data, indent=2)}")
        )

    original_msg_count = len(messages)

    # Run the tool-calling loop — the model may call search_customers,
    # list_all_invoices, etc. before producing a final response
    content, messages = await run_agent_with_tools(
        model=model,
        tools=INVOICE_TOOLS,
        messages=messages,
        token=token,
        company_id=company_id,
        model_factory=_get_model,
    )

    # Try to parse structured response
    try:
        parsed = _extract_json(content)
    except Exception:
        # Model responded in natural language (probably asking for more info)
        new_msgs = messages[original_msg_count:]
        if not new_msgs:
            new_msgs = [AIMessage(content=content)]
        return {
            "final_response": content,
            "messages": new_msgs,
            "pending_intent": "INVOICE_PROCESS",
            "pending_context": {
                "awaiting": "user_details",
                "pending_data": pending_data,
                "pii_mapping": pii_mapping,
            },
        }

    action = parsed.get("action", "").lower()
    data = parsed.get("data", {})

    # ── Read operations — respond immediately ─────────────────
    if action == "list":
        invoices = await spring_boot_client.list_invoices(token, company_id)
        summary = _format_invoice_list(invoices)
        new_msgs = messages[original_msg_count:] + [AIMessage(content=summary)]
        return {
            "final_response": summary,
            "messages": new_msgs,
            "pending_intent": None,
            "pending_context": None,
        }

    if action == "get":
        inv_id = data.get("id")
        if not inv_id:
            msg = "Which invoice would you like to view? Please provide the invoice ID or number."
            return {"final_response": msg, "messages": [AIMessage(content=msg)]}
        invoice = await spring_boot_client.get_invoice(int(inv_id), token, company_id)
        summary = f"**Invoice #{invoice.get('docNumber', inv_id)}**\n" + json.dumps(invoice, indent=2, default=str)
        new_msgs = messages[original_msg_count:] + [AIMessage(content=summary)]
        return {
            "final_response": summary,
            "messages": new_msgs,
        }

    # ── Write operations — build ProposedAction ───────────────
    if action == "create":
        # Merge with pending_data if some fields were omitted in this turn
        if pending_data:
            if not data.get("lines") and pending_data.get("lines"):
                data["lines"] = pending_data["lines"]
            if not data.get("totalAmount") and pending_data.get("totalAmount"):
                data["totalAmount"] = pending_data["totalAmount"]
            if not data.get("customerName") and pending_data.get("customerName"):
                data["customerName"] = pending_data["customerName"]
            if not data.get("customerPhone") and pending_data.get("customerPhone"):
                data["customerPhone"] = pending_data["customerPhone"]
            if not data.get("customerEmail") and pending_data.get("customerEmail"):
                data["customerEmail"] = pending_data["customerEmail"]
            if not data.get("customerAddress") and pending_data.get("customerAddress"):
                data["customerAddress"] = pending_data["customerAddress"]
            if not data.get("customerId") and pending_data.get("customerId"):
                data["customerId"] = pending_data["customerId"]

        # ── Ensure exact invoice number without hallucinated "INV-" prefix ──
        raw_doc = str(data.get("docNumber") or data.get("doc_number") or "").strip()
        user_input = state.get("user_input", "")

        # If model added an 'INV-' prefix, but the user/document never typed 'INV-'
        import re
        if raw_doc.upper().startswith("INV-"):
            bare_num = raw_doc[4:].strip()
            user_has_inv_prefix = bool(re.search(r"\bINV-", user_input, re.IGNORECASE))
            doc_has_inv_prefix = bool(extracted and re.search(r"\bINV-", str(extracted.get("doc_number", "")), re.IGNORECASE))
            if not user_has_inv_prefix and not doc_has_inv_prefix:
                raw_doc = bare_num
                data["docNumber"] = bare_num

        doc_num = raw_doc or "NEW"

        logger.info("Invoice duplicate check started")
        logger.info("Extracted data: %s", extracted)
        logger.info("Parsed invoice data: %s", data)
        logger.info("User input: %s", user_input)
        logger.info("Raw invoice number: '%s'", raw_doc)

        # ── Check duplicate invoice number in Spring Boot ──
        if raw_doc and raw_doc != "NEW":
            try:
                existing_invoices = await spring_boot_client.list_invoices(token, company_id)
                duplicate = next(
                    (inv for inv in existing_invoices if str(inv.get("docNumber", "")).strip().lower() == raw_doc.lower()),
                    None,
                )
                if duplicate:
                    dup_msg = (
                        f"An invoice with number **{raw_doc}** already exists in your account. "
                        f"Please provide a new invoice number."
                    )
                    new_msgs = messages[original_msg_count:] + [AIMessage(content=dup_msg)]
                    return {
                        "final_response": dup_msg,
                        "messages": new_msgs,
                        "pending_intent": "INVOICE_PROCESS",
                        "pending_context": {
                            "awaiting": "doc_number",
                            "pending_data": data,
                            "pii_mapping": pii_mapping,
                        },
                    }
            except Exception as e:
                logger.warning("Failed to check duplicate invoice number: %s", e)

        line_items = []
        for line in data.get("lines", []):
            qty = float(line.get("quantity", 1))
            price = float(line.get("unitPrice", line.get("unit_price", 0)))
            stated_amt = line.get("amount")
            if stated_amt is not None and float(stated_amt) > 0:
                amt = float(stated_amt)
            else:
                amt = round(qty * price, 2)

            line_items.append(LineItemAction(
                description=line.get("description", ""),
                quantity=qty,
                unit_price=price,
                amount=amt,
            ))

        # Prioritize legible final amount stated on the document/tool args over computer recalculation
        extracted_total = extracted.get("total_amount") if extracted else None
        stated_total = data.get("totalAmount") or data.get("total_amount") or extracted_total
        if stated_total is not None and float(stated_total) > 0:
            total = float(stated_total)
        else:
            total = sum(li.amount for li in line_items)

        # The model should have already resolved customer via tools,
        # but fall back to manual lookup if needed
        customer_name = data.get("customerName", data.get("customer_name", ""))
        customer_phone = data.get("customerPhone", data.get("customer_phone", ""))
        customer_email = data.get("customerEmail", data.get("customer_email", ""))
        customer_address = data.get("customerAddress", data.get("customer_address", ""))
        customer_id = data.get("customerId", data.get("customer_id"))

        if extracted:
            if not customer_name:
                customer_name = extracted.get("customer_name") or extracted.get("vendor_name") or ""

            ext_phone = extracted.get("customer_phone") or extracted.get("vendor_phone")
            if ext_phone and (not customer_phone or "<" in str(customer_phone) or "[" in str(customer_phone) or "_NUMBER_" in str(customer_phone)):
                customer_phone = ext_phone
                data["customerPhone"] = ext_phone

            ext_email = extracted.get("customer_email") or extracted.get("vendor_email")
            if ext_email and (not customer_email or "<" in str(customer_email) or "[" in str(customer_email) or "_EMAIL_" in str(customer_email)):
                customer_email = ext_email
                data["customerEmail"] = ext_email

            ext_addr = extracted.get("customer_address") or extracted.get("vendor_address")
            if ext_addr and (not customer_address or "<" in str(customer_address) or "[" in str(customer_address) or "_ADDRESS_" in str(customer_address)):
                customer_address = ext_addr
                data["customerAddress"] = ext_addr

        if pii_mapping:
            if customer_phone:
                customer_phone = unmask_pii(str(customer_phone), pii_mapping)
                data["customerPhone"] = customer_phone
            if customer_email:
                customer_email = unmask_pii(str(customer_email), pii_mapping)
                data["customerEmail"] = customer_email
            if customer_address:
                customer_address = unmask_pii(str(customer_address), pii_mapping)
                data["customerAddress"] = customer_address

        # Check existing customers in the person table by phone or name
        if not customer_id and (customer_phone or customer_name):
            try:
                customers = await spring_boot_client.list_customers(token, company_id)
                for c in customers:
                    if customer_phone and c.get("phone") and str(c.get("phone")).strip() == str(customer_phone).strip():
                        customer_id = c["id"]
                        customer_name = c.get("name", customer_name)
                        if not customer_email and c.get("email"):
                            customer_email = c.get("email")
                        if not customer_address and c.get("addr"):
                            customer_address = c.get("addr")
                        break
                    elif customer_name and c.get("name", "").strip().lower() == customer_name.strip().lower():
                        customer_id = c["id"]
                        if not customer_phone and c.get("phone"):
                            customer_phone = c.get("phone")
                        if not customer_email and c.get("email"):
                            customer_email = c.get("email")
                        if not customer_address and c.get("addr"):
                            customer_address = c.get("addr")
                        break
            except Exception:
                pass  # Best-effort

        # If customer_id is known, fetch any missing details (phone, email, address) from Spring Boot
        if customer_id:
            try:
                customers = await spring_boot_client.list_customers(token, company_id)
                for c in customers:
                    if str(c.get("id")) == str(customer_id):
                        if not customer_name:
                            customer_name = c.get("name", "")
                        if not customer_phone and c.get("phone"):
                            customer_phone = c.get("phone")
                        if not customer_email and c.get("email"):
                            customer_email = c.get("email")
                        if not customer_address and c.get("addr"):
                            customer_address = c.get("addr")
                        break
            except Exception:
                pass

        is_new_customer = bool(not customer_id and customer_name and customer_name.lower() != "unknown customer")

        # Collect identified customer info strictly within scope: name, phone, email, address
        show_name = bool(customer_name) and customer_name.lower() != "unknown customer"

        details = []
        if customer_phone:
            details.append(f"📞 {customer_phone}")
        if customer_email:
            details.append(f"✉️ {customer_email}")
        if customer_address:
            details.append(f"📍 {customer_address}")

        cust_header = ""
        if show_name or details:
            tag = " *(new customer, created on confirm)*" if is_new_customer else ""
            cust_header = (
                    f"👤 **{customer_name or 'Unknown customer'}**{tag}  \n"
                    + "  \n".join(details)
                    + "\n\n"
            )

        action_prompt = (
            f"Click **Confirm** to create customer **{customer_name}** and post this invoice."
            if is_new_customer
            else "Click **Confirm** to post this invoice."
        )

        cust_display = customer_name or "unknown customer"
        summary = f"Create invoice {doc_num} for {cust_display} — ${total:,.2f}"

        proposed = ProposedAction(
            action_type="CREATE_INVOICE",
            summary=summary,
            doc_number=doc_num,
            txn_date=data.get("txnDate", data.get("txn_date")),
            due_date=data.get("dueDate", data.get("due_date")),
            customer_id=int(customer_id) if customer_id else None,
            customer_name=customer_name,
            customer_phone=customer_phone,
            customer_email=customer_email,
            customer_address=customer_address,
            line_items=line_items,
            total_amount=total,
        )

        rows = "\n".join(
            f"  • {_cell(li.description)} — {li.quantity} × ${li.unit_price:,.2f} = **${li.amount:,.2f}**"
            for li in line_items
        )

        confirmation_msg = (
                f"{cust_header}"
                f"**Invoice {doc_num}**"
                + (f" · {proposed.txn_date}" if proposed.txn_date else "")
                + "\n\n"
                  f"{rows}\n\n"
                  f"**Total: ${total:,.2f}**\n\n"
                  f"{action_prompt}"
        )

        new_msgs = messages[original_msg_count:] + [AIMessage(content=confirmation_msg)]

        return {
            "proposed_action": proposed.model_dump(),
            "confirmation_status": "pending",
            "final_response": confirmation_msg,
            "messages": new_msgs,
            "pending_intent": None,
            "pending_context": None,
        }

    if action == "delete":
        inv_id = data.get("id")
        proposed = ProposedAction(
            action_type="DELETE_INVOICE",
            summary=f"Delete invoice #{inv_id}",
            target_id=int(inv_id) if inv_id else None,
        )
        new_msgs = messages[original_msg_count:] + [AIMessage(content=f"Delete invoice #{inv_id}?")]
        return {
            "proposed_action": proposed.model_dump(),
            "confirmation_status": "pending",
            "final_response": f"Are you sure you want to delete invoice #{inv_id}? Click **Confirm** to proceed.",
            "messages": new_msgs,
        }

    # Fallback
    new_msgs = messages[original_msg_count:]
    if not new_msgs:
        new_msgs = [AIMessage(content=content)]
    return {
        "final_response": content,
        "messages": new_msgs,
    }


def _format_invoice_list(invoices: list[dict]) -> str:
    if not invoices:
        return "No invoices found."
    lines = ["**Your Invoices:**\n"]
    for inv in invoices[:20]:
        status = inv.get("status", "UNKNOWN")
        total = inv.get("totalAmt", 0)
        lines.append(
            f"• **#{inv.get('docNumber', inv['id'])}** — "
            f"${float(total):,.2f} — {status} — {inv.get('txnDate', 'N/A')}"
        )
    if len(invoices) > 20:
        lines.append(f"\n...and {len(invoices) - 20} more.")
    return "\n".join(lines)


def _extract_json(text: str) -> dict:
    """Best-effort JSON extraction from model output."""
    import re
    # Try to find JSON block in markdown code fences
    match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if match:
        return json.loads(match.group(1))
    # Try raw JSON
    start = text.find("{")
    end = text.rfind("}") + 1
    if start >= 0 and end > start:
        return json.loads(text[start:end])
    raise ValueError("No JSON found in response")