import pytest
from fastapi.testclient import TestClient
from main import app, generate_features
import pandas as pd

client = TestClient(app)

def test_insufficient_historical_data_returns_400():
    """FR-62 & FR-63: Guard against predicting with fewer than 3 months of historical data."""
    payload = {
        "companyId": "1",
        "forecastType": "Expense",
        "category": "Total",
        "monthsAhead": 3,
        "historicalData": [
            {"month": "2026-01-01", "amount": 1000.0},
            {"month": "2026-02-01", "amount": 1200.0}
        ]
    }
    response = client.post("/predict", json=payload)
    assert response.status_code == 400
    assert "Insufficient historical data" in response.json()["detail"]

def test_successful_forecasting_prediction():
    """FR-62, FR-63, FR-64, FR-66: Generate monthly predictions with confidence intervals."""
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
            {"month": "2025-12-01", "amount": 13000.0}
        ]
    }
    response = client.post("/predict", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["category"] == "Consulting Revenue"
    assert len(data["predictions"]) == 3
    for pred in data["predictions"]:
        assert "predictedAmount" in pred
        assert pred["predictedAmount"] > 0
        assert pred["lowerBound"] <= pred["predictedAmount"] <= pred["upperBound"]
