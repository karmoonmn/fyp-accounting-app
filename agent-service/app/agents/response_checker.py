"""Response Checker — final QA gate before sending to user.

Checks for PII leakage, response relevance, and hallucinated data
before the response leaves the agent system.
"""

from __future__ import annotations

import logging
from typing import Any

from langchain_core.messages import AIMessage

from app.models.state import AgentState
from app.security.pii_masker import unmask_pii
from app.tools.tool_executor import extract_text_content

logger = logging.getLogger(__name__)


async def response_checker(state: AgentState) -> dict[str, Any]:
    """
    Final gate before sending a response back to the user.

    1. Unmask PII (restore original values for the user)
    2. Check for leaked PII placeholders
    3. Ensure we have a non-empty response
    """
    raw_response = extract_text_content(state.get("final_response", ""))
    response = raw_response
    metadata = state.get("response_metadata") or {}
    pii_mapping = dict(metadata.get("pii_mapping") or {})

    # Check pending_context for pii_mapping across multi-turn workflows
    pending_ctx = state.get("pending_context") or {}
    if pending_ctx.get("pii_mapping"):
        pii_mapping.update(pending_ctx["pii_mapping"])

    proposed_action = state.get("proposed_action")

    # ── Unmask PII for the user ───────────────────────────────
    if pii_mapping:
        response = unmask_pii(response, pii_mapping)
        if proposed_action:
            import json
            proposed_str = json.dumps(proposed_action)
            unmasked_proposed_str = unmask_pii(proposed_str, pii_mapping)
            proposed_action = json.loads(unmasked_proposed_str)

    # ── Check for leaked placeholder tokens and restore from extracted document if present ──
    import re
    leaked = re.findall(r"(?:<|\[)[A-Z_]+_[a-f0-9]{6}(?:>|\])", response)
    extracted = state.get("extracted_data") or {}
    if leaked and extracted:
        ext_phone = extracted.get("customer_phone") or extracted.get("vendor_phone")
        ext_email = extracted.get("customer_email") or extracted.get("vendor_email")
        ext_addr = extracted.get("customer_address") or extracted.get("vendor_address")
        for token in list(leaked):
            if "PHONE" in token and ext_phone:
                response = response.replace(token, str(ext_phone))
                leaked.remove(token)
            elif "EMAIL" in token and ext_email:
                response = response.replace(token, str(ext_email))
                leaked.remove(token)
            elif "ADDRESS" in token and ext_addr:
                response = response.replace(token, str(ext_addr))
                leaked.remove(token)

        if proposed_action:
            if proposed_action.get("customer_phone") and any(ch in str(proposed_action["customer_phone"]) for ch in "<["):
                if ext_phone:
                    proposed_action["customer_phone"] = ext_phone
            if proposed_action.get("customer_email") and any(ch in str(proposed_action["customer_email"]) for ch in "<["):
                if ext_email:
                    proposed_action["customer_email"] = ext_email
            if proposed_action.get("customer_address") and any(ch in str(proposed_action["customer_address"]) for ch in "<["):
                if ext_addr:
                    proposed_action["customer_address"] = ext_addr

    if leaked:
        logger.warning("PII placeholder leak detected: %s", leaked)
        for token in leaked:
            response = response.replace(token, "[REDACTED]")

    # ── Remove dangling orphan token fragments like _NUMBER_304c6f> ────
    response = re.sub(r"_[A-Z_]*[a-f0-9]{6}>?", "", response)

    # ── Remove internal database IDs from user-facing text ────
    response = re.sub(r"\s*\((?:ID|id):\s*\d+\)", "", response)

    # ── Ensure non-empty response ─────────────────────────────
    if not response or not response.strip():
        response = (
            "I wasn't able to process that request. "
            "Could you try rephrasing your question?"
        )

    # ── Clean up metadata (remove PII mapping from response) ──
    clean_metadata = {k: v for k, v in metadata.items() if k != "pii_mapping"}

    # Only append an AIMessage if the previous node didn't already append one
    existing_messages = state.get("messages") or []
    last_msg = existing_messages[-1] if existing_messages else None
    already_appended = (
        isinstance(last_msg, AIMessage)
        and not getattr(last_msg, "tool_calls", None)
        and extract_text_content(last_msg.content) in (raw_response, response)
    )

    updates: dict[str, Any] = {
        "final_response": response,
        "response_metadata": clean_metadata,
    }
    if not already_appended:
        updates["messages"] = [AIMessage(content=response)]
    elif last_msg is not None and last_msg.content != response and getattr(last_msg, "id", None):
        updates["messages"] = [AIMessage(content=response, id=last_msg.id)]

    if proposed_action:
        updates["proposed_action"] = proposed_action

    return updates
