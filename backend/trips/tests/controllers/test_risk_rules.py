"""GET /api/v1/risk-rules (T025): generated from the domain table, same shape as contracts/api.md.

The expected body is identical to `frontend/src/api/mock/riskRules.ts`, which the UI uses today.
"""

from rest_framework.test import APIClient

EXPECTED = {
    "levels": [
        {"level": 1, "name": "Low", "color": "#3FA672"},
        {"level": 2, "name": "Moderate", "color": "#E3B505"},
        {"level": 3, "name": "High", "color": "#F07B22"},
        {"level": 4, "name": "Severe", "color": "#D93A3A"},
        {"level": 5, "name": "No Travel", "color": "#A46BE8"},
    ],
    "thresholds": {
        "wind_mph": [
            {"level": 1, "max_exclusive": 25},
            {"level": 2, "min": 25, "max_exclusive": 35},
            {"level": 3, "min": 35, "max_exclusive": 45},
            {"level": 4, "min": 45, "max_exclusive": 55},
            {"level": 5, "min": 55},
        ],
        "rain_in_hr": [
            {"level": 1, "max_exclusive": 0.1},
            {"level": 2, "min": 0.1, "max_exclusive": 0.25},
            {"level": 3, "min": 0.25, "max_exclusive": 0.5},
            {"level": 4, "min": 0.5, "max_inclusive": 1.0},
            {"level": 5, "min_exclusive": 1.0},
        ],
        "snow_in_hr": [
            {"level": 1, "max_exclusive": 0.5},
            {"level": 2, "min": 0.5, "max_exclusive": 1.0},
            {"level": 3, "min": 1.0, "max_exclusive": 2.0},
            {"level": 4, "min": 2.0, "max_inclusive": 3.0},
            {"level": 5, "min_exclusive": 3.0},
        ],
    },
    "load_rules": [
        {"wind_min": 45, "wind_max_exclusive": 55, "load_gt_lb": 30000, "level": 5},
        {"wind_min": 35, "wind_max_exclusive": 45, "load_gt_lb": 40000, "level": 4},
    ],
}


def test_risk_rules_are_generated_from_the_threshold_table() -> None:
    response = APIClient().get("/api/v1/risk-rules")

    assert response.status_code == 200
    assert response.json() == EXPECTED


def test_risk_rules_can_be_cached_by_clients() -> None:
    response = APIClient().get("/api/v1/risk-rules")

    assert "max-age=3600" in response["Cache-Control"]
