"""Analytics Agent — forecasting via the ML service.

Calls the existing ML microservice (:8001) to generate income/expense
forecasts and translates the predictions into natural language insights.
"""

from __future__ import annotations

import json
import logging
from datetime import date, timedelta
from typing import Any

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI

from app.clients import ml_client, spring_boot_client
from app.config import settings
from app.utils.llm import get_resilient_model
from app.models.state import AgentState
from app.utils.message_trimmer import prepare_messages_for_llm
from app.utils.llm_retry import invoke_with_retry

logger = logging.getLogger(__name__)

ANALYTICS_SYSTEM_PROMPT = """\
You are a Financial Analytics Agent. Determine the forecast horizon and period
from the user's question.

Respond with JSON only:
{
  "months_ahead": 6,
  "period": "monthly"
}

Valid periods: "monthly", "weekly", "yearly". Default months_ahead is 6, period is "monthly".
"""


def _get_model():
    return get_resilient_model(temperature=0.1)


async def analytics_agent(state: AgentState) -> dict[str, Any]:
    """Generate financial forecasts using the real Spring Boot /api/reports/forecast endpoint."""
    model = _get_model()
    token = state["auth_token"]
    company_id = state["company_id"]

    # Step 1: Determine horizon & period from user question
    messages = prepare_messages_for_llm(
        system_prompt=ANALYTICS_SYSTEM_PROMPT,
        state_messages=state["messages"],
        conversation_summary=state.get("conversation_summary"),
    )

    response = await invoke_with_retry(
        call_factory=lambda: _get_model().ainvoke(messages)
    )

    months_ahead = 6
    period = "monthly"
    try:
        plan = _extract_json(response.content)
        if isinstance(plan.get("months_ahead"), int) and 1 <= plan["months_ahead"] <= 24:
            months_ahead = plan["months_ahead"]
        elif isinstance(plan.get("forecasts"), list) and plan["forecasts"]:
            m = plan["forecasts"][0].get("months_ahead")
            if isinstance(m, int) and 1 <= m <= 24:
                months_ahead = m
        if plan.get("period") in ("monthly", "weekly", "yearly"):
            period = plan["period"]
    except Exception:
        pass

    # Step 2: Fetch real forecast & historical data from Spring Boot (/api/reports/forecast)
    try:
        forecast_res = await spring_boot_client.get_forecast(
            months_ahead=months_ahead,
            period=period,
            token=token,
            company_id=company_id,
        )
    except Exception as e:
        logger.warning("Failed to fetch /api/reports/forecast: %s", e)
        msg = "I couldn't retrieve the forecast from the accounting service right now. Please try again in a moment."
        return {
            "final_response": msg,
            "messages": [AIMessage(content=msg)],
            "response_metadata": {
                **(state.get("response_metadata") or {}),
                "tools_used": ["analytics_agent"],
            },
        }

    historical_data = forecast_res.get("historicalData") or []
    forecast_data = (forecast_res.get("forecastData") or [])[:months_ahead]
    if not forecast_data:
        msg = "There isn't enough historical accounting data yet to generate an actual forecast."
        return {
            "final_response": msg,
            "messages": [AIMessage(content=msg)],
            "response_metadata": {
                **(state.get("response_metadata") or {}),
                "tools_used": ["analytics_agent"],
            },
        }

    # Step 3: Synthesize using ONLY actual backend/ML numbers
    synthesis_messages = [
        SystemMessage(content=(
            "You are a financial analyst. Interpret these actual ML forecasting results "
            "and provide actionable insights. Use ONLY the exact numbers provided in the JSON below—"
            "do NOT invent, estimate, or alter any figures. Structure your reply cleanly with markdown: "
            "use `#` / `##` headings, bullet points, a markdown table for projections, "
            "and a `>` blockquote for your key takeaway.\n"
            "Include:\n"
            "- Projected revenue, expenses, and net profit per period with exact dollar amounts\n"
            "- Comparison with recent actual historical periods\n"
            "- 90% confidence range (lowerRevenueBound - upperRevenueBound) when present\n"
            "- Key category drivers from projectedIncomeByCategory / projectedExpenseByCategory\n"
            "- Actionable recommendations."
        )),
        HumanMessage(content=(
            f"User's question: {state['user_input']}\n\n"
            f"Actual forecast report data (/api/reports/forecast):\n"
            f"{json.dumps({'modelMetrics': forecast_res.get('modelMetrics'), 'historicalData': historical_data[-12:], 'forecastData': forecast_data, 'projectedIncomeByCategory': forecast_res.get('projectedIncomeByCategory', []), 'projectedExpenseByCategory': forecast_res.get('projectedExpenseByCategory', [])}, indent=2, default=str)}"
        ))
    ]

    final = await model.ainvoke(synthesis_messages)
    chart_payload = _build_forecast_chart(forecast_data)

    metadata = {
        **(state.get("response_metadata") or {}),
        "tools_used": ["analytics_agent", "reports_forecast"],
        "forecasts_run": len(forecast_data),
    }
    if chart_payload:
        metadata["chart"] = chart_payload

    return {
        "final_response": final.content,
        "query_results": forecast_data,
        "messages": [AIMessage(content=final.content)],
        "response_metadata": metadata,
    }


def _build_forecast_chart(forecast_data: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Build a chronological Recharts area chart from /api/reports/forecast (0 extra LLM tokens)."""
    if not forecast_data:
        return None

    rows: list[dict[str, Any]] = []
    for item in forecast_data:
        month = str(item.get("month") or "")
        if not month:
            continue
        rows.append({
            "month": month,
            "revenue": round(float(item.get("revenue") or 0), 2),
            "expenses": round(float(item.get("expenses") or 0), 2),
        })

    if not rows:
        return None

    return {
        "type": "area",
        "title": "ML Financial Forecast",
        "xKey": "month",
        "series": [
            {"key": "revenue", "label": "Forecast Revenue", "color": "#0F766E"},
            {"key": "expenses", "label": "Forecast Expenses", "color": "#F59E0B"},
        ],
        "data": rows,
    }


def _extract_json(text: str) -> dict:
    import re
    match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if match:
        return json.loads(match.group(1))
    start = text.find("{")
    end = text.rfind("}") + 1
    if start >= 0 and end > start:
        return json.loads(text[start:end])
    raise ValueError("No JSON found")
