"""PII masking layer using Microsoft Presidio.

Masks sensitive data (SSN, credit cards, phone numbers, emails) before
sending user input to Gemini, and can reverse the masking for the final
response back to the user.
"""

from __future__ import annotations

import logging
import uuid
from typing import Optional

from app.config import settings

logger = logging.getLogger(__name__)

# Lazy-loaded singletons
_analyzer = None
_anonymizer = None
_pii_disabled = False


def _get_analyzer():
    global _analyzer, _pii_disabled
    if _pii_disabled or not settings.enable_pii_masking:
        return None
    if _analyzer is None:
        try:
            from presidio_analyzer import AnalyzerEngine
            _analyzer = AnalyzerEngine()
            logger.info("Presidio AnalyzerEngine initialized.")
        except Exception as e:
            _pii_disabled = True
            logger.warning(
                "Presidio AnalyzerEngine unavailable (%s). PII masking disabled.", e
            )
    return _analyzer


def _get_anonymizer():
    global _anonymizer, _pii_disabled
    if _pii_disabled or not settings.enable_pii_masking:
        return None
    if _anonymizer is None:
        try:
            from presidio_anonymizer import AnonymizerEngine
            _anonymizer = AnonymizerEngine()
            logger.info("Presidio AnonymizerEngine initialized.")
        except Exception as e:
            _pii_disabled = True
            logger.warning(
                "Presidio AnonymizerEngine unavailable (%s). PII masking disabled.", e
            )
    return _anonymizer


# The entity types we care about in a financial context
# NOTE: US_DRIVER_LICENSE is intentionally excluded — it false-positives on
# 6-digit invoice/document numbers like "260618".
_ENTITIES = [
    "CREDIT_CARD",
    "CRYPTO",
    "EMAIL_ADDRESS",
    "IBAN_CODE",
    "IP_ADDRESS",
    "NRP",
    "PHONE_NUMBER",
    "US_BANK_NUMBER",
    "US_SSN",
    "US_PASSPORT",
]


def mask_pii(text: str) -> tuple[str, dict[str, str]]:
    """
    Detect and mask PII in *text*.

    Returns:
        A tuple of (masked_text, mapping) where *mapping* maps each
        placeholder token back to the original value so that
        ``unmask_pii`` can reverse the operation.
    """
    analyzer = _get_analyzer()
    anonymizer = _get_anonymizer()

    if analyzer is None or anonymizer is None:
        return text, {}

    results = analyzer.analyze(text=text, entities=_ENTITIES, language="en")

    if not results:
        return text, {}

    # Discard overlapping entity spans (longer span wins, e.g. PHONE_NUMBER over sub-spans)
    sorted_res = sorted(results, key=lambda r: (r.start, -(r.end - r.start)))
    filtered_results = []
    last_end = -1
    for r in sorted_res:
        if r.start >= last_end:
            filtered_results.append(r)
            last_end = r.end

    # Build a deterministic replacement mapping from right to left
    mapping: dict[str, str] = {}
    sorted_results = sorted(filtered_results, key=lambda r: r.start, reverse=True)

    masked = text
    for result in sorted_results:
        original = text[result.start : result.end]
        placeholder = f"<{result.entity_type}_{uuid.uuid4().hex[:6]}>"
        mapping[placeholder] = original
        masked = masked[: result.start] + placeholder + masked[result.end :]

    logger.info("Masked %d PII entities.", len(mapping))
    return masked, mapping


def unmask_pii(text: str, mapping: dict[str, str]) -> str:
    """Replace placeholder tokens with their original PII values."""
    if not text:
        return text
    result = text
    if mapping:
        for placeholder, original in mapping.items():
            # First try exact placeholder e.g. <PHONE_NUMBER_abcd12> or [PHONE_NUMBER_abcd12]
            result = result.replace(placeholder, original)

            # Handle variations: stripped brackets or square brackets
            inner = placeholder.strip("<>[]")
            result = result.replace(f"<{inner}>", original)
            result = result.replace(f"[{inner}]", original)
            result = result.replace(inner, original)

    # Clean up any dangling orphan token fragments like _NUMBER_304c6f>
    import re
    result = re.sub(r"_[A-Z_]*[a-f0-9]{6}>?", "", result)

    return result
