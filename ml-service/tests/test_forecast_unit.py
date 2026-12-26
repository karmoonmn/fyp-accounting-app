import pytest
from fastapi.testclient import TestClient
from main import app, generate_features
import pandas as pd

client = TestClient(app)


def test_health_endpoint_reports_chronos_model():
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "chronos-bolt" in body["model_id"]


def test_insufficient_historical_data_returns_400():
    """FR-62 & FR-63: Guard against predicting with fewer than 3 months of historical data."""
    payload = {
        "companyId": "1",
        "forecastType": "Expense",
        "category": "Total",
        "monthsAhead": 3,
        "historicalData": [
            {"month": "2026-01-01", "amount": 1000.0},
            {"month": "2026-02-01", "amount": 1200.0},
        ],
    }
    response = client.post("/predict", json=payload)
    assert response.status_code == 400
    assert "Insufficient historical data" in response.json()["detail"]


def test_successful_forecasting_prediction():
    """FR-62, FR-63, FR-64, FR-66: Generate monthly predictions with P10-P90 confidence intervals using Chronos-Bolt."""
    payload = {
        "companyId": "1",
        "forecastType": "Income",
        "category": "Consulting Revenue",
        "monthsAhead": 3,
        "historicalData": [
            {"month": "2025-07-01", "amount": 10000.0},
            {"month": "2025-08-01", "amount": 11000.0},
            {"month": "2025-09-01", "amount": 10500.0},
            {"month": "2025-10-01", "amount": 12000.0},
            {"month": "2025-11-01", "amount": 12500.0},
            {"month": "2025-12-01", "amount": 13000.0},
        ],
    }
    response = client.post("/predict", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["category"] == "Consulting Revenue"
    assert data["metrics"]["engine"] == "chronos-bolt"
    assert "Chronos-Bolt" in data["metrics"]["model_used"]
    assert len(data["predictions"]) == 3
    for pred in data["predictions"]:
        assert "predictedAmount" in pred
        assert pred["predictedAmount"] > 0
        assert pred["lowerBound"] <= pred["predictedAmount"] <= pred["upperBound"]


def test_weekly_and_yearly_periods_supported():
    """Verify weekly and yearly granularities return properly formatted labels and bounds."""
    yearly_payload = {
        "companyId": "1",
        "forecastType": "revenue",
        "category": "Total",
        "period": "yearly",
        "monthsAhead": 2,
        "historicalData": [
            {"month": "2022", "amount": 200000.0},
            {"month": "2023", "amount": 240000.0},
            {"month": "2024", "amount": 290000.0},
            {"month": "2025", "amount": 350000.0},
        ],
    }
    res_y = client.post("/predict", json=yearly_payload)
    assert res_y.status_code == 200
    preds_y = res_y.json()["predictions"]
    assert [p["month"] for p in preds_y] == ["2026", "2027"]

    weekly_payload = {
        "companyId": "1",
        "forecastType": "expense",
        "category": "Cloud",
        "period": "weekly",
        "monthsAhead": 4,
        "historicalData": [
            {"month": "2025-11-03", "amount": 500.0},
            {"month": "2025-11-10", "amount": 520.0},
            {"month": "2025-11-17", "amount": 540.0},
            {"month": "2025-11-24", "amount": 560.0},
            {"month": "2025-12-01", "amount": 580.0},
            {"month": "2025-12-08", "amount": 600.0},
        ],
    }
    res_w = client.post("/predict", json=weekly_payload)
    assert res_w.status_code == 200
    assert len(res_w.json()["predictions"]) == 4


def test_zero_series_fastpath():
    """Inactive accounts with all-zero history should cleanly predict 0.0 without errors."""
    payload = {
        "companyId": "1",
        "forecastType": "expense",
        "category": "Unused Account",
        "monthsAhead": 3,
        "historicalData": [
            {"month": "2025-09-01", "amount": 0.0},
            {"month": "2025-10-01", "amount": 0.0},
            {"month": "2025-11-01", "amount": 0.0},
            {"month": "2025-12-01", "amount": 0.0},
        ],
    }
    res = client.post("/predict", json=payload)
    assert res.status_code == 200
    for pred in res.json()["predictions"]:
        assert pred["predictedAmount"] == 0.0
        assert pred["lowerBound"] == 0.0
        assert pred["upperBound"] == 0.0
