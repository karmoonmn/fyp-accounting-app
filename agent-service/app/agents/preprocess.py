"""Preprocess Node — multimodal entry point.

Handles text, image, and PDF inputs.  For images/PDFs it uses
Gemini 2.5 Flash's native multimodal capability to extract content.
PII masking is applied before any data leaves this node.
"""

from __future__ import annotations

import base64
import logging
from typing import Any

from langchain_core.messages import HumanMessage
from langchain_google_genai import ChatGoogleGenerativeAI

from app.config import settings
from app.utils.llm import get_resilient_model
from app.models.state import AgentState
from app.models.classification import DocumentExtractionResult
from app.security.pii_masker import mask_pii

logger = logging.getLogger(__name__)


def _get_model():
    return get_resilient_model(temperature=0.1)


async def preprocess_node(state: AgentState) -> dict[str, Any]:
    """
    First node in the graph.

    1. Detect input type (text / image / pdf).
    2. If image → use Gemini multimodal to extract structured data.
    3. If PDF → extract text, then structure it via Gemini.
    4. Apply PII masking on all extracted text.
    5. Return updated state fields.
    """
    input_type = state.get("input_type", "text")
    user_input = state.get("user_input", "")
    file_bytes = state.get("file_bytes")

    extracted_data = None
    processed_input = user_input

    if input_type == "image" and file_bytes:
        extracted_data = await _process_image(file_bytes, user_input)
        processed_input = (
            f"{user_input}\n\n[Extracted from image: {extracted_data}]"
            if user_input
            else f"[Extracted from image: {extracted_data}]"
        )

    elif input_type == "pdf" and file_bytes:
        pdf_text = _extract_pdf_text(file_bytes)
        extracted_data = await _structure_pdf_text(pdf_text, user_input)
        processed_input = (
            f"{user_input}\n\n[Extracted from PDF: {extracted_data}]"
            if user_input
            else f"[Extracted from PDF: {extracted_data}]"
        )

    # Apply PII masking on user input and text sent to Gemini
    masked_input, pii_mapping = mask_pii(processed_input)

    return {
        "user_input": masked_input,
        "extracted_data": extracted_data,
        "messages": [HumanMessage(content=masked_input)],
        "response_metadata": {"pii_mapping": pii_mapping},
    }


def _normalize_extracted_data(data: dict) -> dict:
    """Normalize single-party invoice data so customer name, phone, email, and address are assigned properly."""
    if not isinstance(data, dict):
        return data

    doc_type = data.get("document_type")
    if doc_type == "invoice":
        # If only one party name was found, map it to customer_name
        if not data.get("customer_name") and data.get("vendor_name"):
            data["customer_name"] = data["vendor_name"]
            data["vendor_name"] = None

        # If phone was put in vendor_phone or notes, map it to customer_phone
        if not data.get("customer_phone"):
            if data.get("vendor_phone"):
                data["customer_phone"] = data["vendor_phone"]
                data["vendor_phone"] = None
            elif data.get("notes"):
                candidate = str(data["notes"]).strip()
                digits = [c for c in candidate if c.isdigit()]
                if len(digits) >= 7 and len(candidate) <= 30:
                    data["customer_phone"] = candidate
                    data["notes"] = None

        # If doc_number contains an address (e.g. 'Blk 315 Sembawang Vista...'), map to customer_address
        if not data.get("customer_address") and data.get("doc_number"):
            candidate = str(data["doc_number"]).strip()
            addr_keywords = ["blk", "block", "street", "st", "ave", "avenue", "road", "rd", "vista", "drive", "dr", "#"]
            if any(kw in candidate.lower() for kw in addr_keywords):
                data["customer_address"] = candidate
                data["doc_number"] = None

    return data


async def _process_image(image_bytes: bytes, context: str) -> dict | None:
    """Use Gemini 2.5 Flash multimodal to extract invoice/receipt data from an image."""
    model = _get_model()

    b64 = base64.standard_b64encode(image_bytes).decode("utf-8")

    message = HumanMessage(
        content=[
            {"type": "text", "text": (
                "You are an expert financial document parser. "
                "Extract all structured data from this document image. "
                "Identify: document type (invoice, bill, or bank statement), vendor name, "
                "customer name, customer phone number (customer_phone), customer email (customer_email), "
                "customer address (customer_address), vendor phone number (vendor_phone), "
                "document number, date, due date, line items "
                "(description, quantity, unit price, amount), total amount, tax details (tax amount or percentage), "
                "and any notes/memo. "
                "For invoices: if there is only one name and contact info on the document, map them to customer_name, customer_phone, and customer_address, "
                "unless the document explicitly labels them as vendor or supplier. "
                f"Additional context from user: {context}"
            )},
            {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}},
        ]
    )

    try:
        structured_model = model.with_structured_output(DocumentExtractionResult)
        result: DocumentExtractionResult = await structured_model.ainvoke([message])
        return _normalize_extracted_data(result.model_dump())
    except Exception:
        logger.exception("Image extraction failed, falling back to raw text extraction.")
        raw = await model.ainvoke([message])
        return {"raw_text": raw.content, "document_type": "unknown"}


def _extract_pdf_text(pdf_bytes: bytes) -> str:
    """Extract text from a PDF using PyPDF2."""
    try:
        import io
        from PyPDF2 import PdfReader

        reader = PdfReader(io.BytesIO(pdf_bytes))
        pages = []
        for page in reader.pages:
            text = page.extract_text()
            if text:
                pages.append(text)
        return "\n\n".join(pages)
    except Exception:
        logger.exception("PDF text extraction failed.")
        return ""


async def _structure_pdf_text(pdf_text: str, context: str) -> dict | None:
    """Send extracted PDF text to Gemini for structuring."""
    if not pdf_text.strip():
        return None

    model = _get_model()

    message = HumanMessage(
        content=(
            "You are an expert financial document parser. "
            "The following text was extracted from a PDF document. "
            "Extract all structured financial data from it. "
            "Identify document type (invoice, bill, or bank statement), vendor name, "
            "customer name, customer phone number (customer_phone), customer email (customer_email), "
            "customer address (customer_address), invoice/document number, transaction date, amount, and tax details. "
            "For invoices: if there is only one name and contact info on the document, map them to customer_name, customer_phone, and customer_address, "
            "unless the document explicitly labels it as a vendor or supplier.\n\n"
            f"PDF Text:\n{pdf_text}\n\n"
            f"Additional context: {context}"
        )
    )

    try:
        structured_model = model.with_structured_output(DocumentExtractionResult)
        result: DocumentExtractionResult = await structured_model.ainvoke([message])
        return _normalize_extracted_data(result.model_dump())
    except Exception:
        logger.exception("PDF structuring failed.")
        return {"raw_text": pdf_text, "document_type": "unknown"}
