"""The Mapbox token never reaches the logs (config/log_filters.py, prod LOGGING)."""

import importlib
import logging

import pytest

from config.log_filters import RedactSecrets

URL = "https://api.mapbox.com/directions/v5/x?alternatives=true&access_token=pk.secret123&steps=0"


def record(msg: str, *args: object) -> logging.LogRecord:
    return logging.LogRecord("httpx", logging.INFO, __file__, 1, msg, args, None)


def test_a_token_in_the_message_arguments_is_masked() -> None:
    entry = record('HTTP Request: GET %s "%s"', URL, "HTTP/1.1 200 OK")

    assert RedactSecrets().filter(entry) is True
    text = entry.getMessage()
    assert "pk.secret123" not in text
    assert "access_token=***&steps=0" in text
    assert text.endswith('"HTTP/1.1 200 OK"')


def test_a_token_at_the_end_of_a_plain_message_is_masked() -> None:
    entry = record("calling ...?access_token=pk.secret123")
    RedactSecrets().filter(entry)
    assert entry.getMessage() == "calling ...?access_token=***"


def test_other_messages_are_left_alone() -> None:
    entry = record("planned %d routes", 3)
    RedactSecrets().filter(entry)
    assert entry.msg == "planned %d routes"
    assert entry.args == (3,)


def test_production_logging_redacts_and_quiets_the_http_client(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DJANGO_SECRET_KEY", "test-only")
    prod = importlib.import_module("config.settings.prod")

    logging_config = prod.LOGGING
    assert logging_config["handlers"]["console"]["filters"] == ["redact"]
    assert logging_config["filters"]["redact"]["()"] == "config.log_filters.RedactSecrets"
    assert logging_config["loggers"]["httpx"]["level"] == "WARNING"
    assert logging_config["loggers"]["httpcore"]["level"] == "WARNING"
