"""Structured-output schemas for the Classification Agent."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class ClassificationResult(BaseModel):
    """
    Gemini 2.5 Flash returns this via ``with_structured_output``.

    The classifier inspects the (possibly multimodal) user input and
    decides which downstream agent pipeline should handle it.
    """

    intent: Literal[
        "INVOICE_PROCESS",
        "EXPENSE_MGMT",
        "RAG_QUERY",
        "ANALYTICS",
        "OUT_OF_SCOPE",
    ] = Field(
        description=(
            "The routing label.  "
            "INVOICE_PROCESS  — user wants to create / read / update / delete an invoice.  "
            "EXPENSE_MGMT     — user wants to create / read / update / delete a bill or expense.  "
            "RAG_QUERY        — user is asking a financial question (revenue, cost, profit, trends).  "
            "ANALYTICS        — user wants forecasting or predictive analytics.  "
            "OUT_OF_SCOPE     — the request has nothing to do with accounting."
        )
    )

    confidence: float = Field(
        ge=0.0,
        le=1.0,
        description="Model's self-assessed confidence in the classification (0-1).",
    )

    reasoning: str = Field(
        description="One-sentence explanation of why this intent was chosen.",
    )


class DocumentExtractionResult(BaseModel):
    """Structured output when Gemini extracts data from an image/PDF."""

    document_type: Literal["invoice", "bill", "bank_statement", "receipt", "unknown"] = Field(
        description="The detected document type (invoice, bill, bank statement, receipt, or unknown)."
    )
    vendor_name: str | None = Field(
        default=None,
        description="Vendor / supplier name. On an invoice, if only one party/person name appears without explicit vendor/supplier/from labels, leave this empty."
    )
    customer_name: str | None = Field(
        default=None,
        description="Customer / client name. On an invoice, if there is only one party/person name (e.g. handwritten contractor slip or quotation), ALWAYS map that name here unless explicitly labeled as vendor/supplier."
    )
    customer_phone: str | None = Field(
        default=None,
        description="Customer contact phone number if present on the document (e.g. +65 82575774). Do NOT put this in notes."
    )
    customer_email: str | None = Field(
        default=None,
        description="Customer email address if present on the document."
    )
    customer_address: str | None = Field(
        default=None,
        description="Customer billing or job site address if present on the document (e.g. Blk 315 Sembawang Vista #07-175). Do NOT confuse this with the invoice number."
    )
    vendor_phone: str | None = Field(
        default=None,
        description="Vendor / supplier contact phone number if present on the document."
    )
    doc_number: str | None = Field(default=None, description="Invoice, bill, or reference number.")
    date: str | None = Field(default=None, description="Transaction date (YYYY-MM-DD).")
    due_date: str | None = Field(default=None, description="Due date (YYYY-MM-DD).")
    currency: str = Field(default="USD", description="Currency code.")
    line_items: list[LineItemExtraction] = Field(
        default_factory=list, description="Extracted line items."
    )
    total_amount: float | None = Field(default=None, description="Total transaction amount.")
    tax_amount: float | None = Field(default=None, description="Tax or VAT amount.")
    tax_details: str | None = Field(default=None, description="Tax rate, tax breakdown, or tax details.")
    notes: str | None = Field(default=None, description="Any memo or notes other than phone numbers.")


class LineItemExtraction(BaseModel):
    """A single line item extracted from a document."""

    description: str = Field(description="Line item description.")
    quantity: float = Field(default=1.0, description="Quantity.")
    unit_price: float = Field(default=0.0, description="Unit price.")
    amount: float = Field(default=0.0, description="Line total.")


# Fix forward reference — LineItemExtraction is used inside DocumentExtractionResult
DocumentExtractionResult.model_rebuild()
