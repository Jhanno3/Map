"""Every error leaves the API in one shape (contracts/api.md):

{"error": {"code": "...", "message": "...", "details": {...}}}
"""

from __future__ import annotations

from typing import Any, cast

from django.http import Http404
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler

from trips.domain.errors import (
    ClockOutOfSync,
    ClockRegression,
    DomainError,
    HeatmapNotFound,
    InvalidTransition,
    LocationNotFound,
    NoRoute,
    ProviderError,
    RouteNotFound,
    TripChanged,
    TripNotFound,
)

# Most specific first: the first matching class wins.
_DOMAIN_ERRORS: list[tuple[type[DomainError], int, str]] = [
    (TripNotFound, status.HTTP_404_NOT_FOUND, "not_found"),
    (HeatmapNotFound, status.HTTP_404_NOT_FOUND, "not_found"),
    (RouteNotFound, status.HTTP_404_NOT_FOUND, "not_found"),
    (InvalidTransition, status.HTTP_409_CONFLICT, "invalid_transition"),
    (ClockRegression, status.HTTP_409_CONFLICT, "clock_regression"),
    (ClockOutOfSync, status.HTTP_409_CONFLICT, "clock_out_of_sync"),
    (TripChanged, status.HTTP_409_CONFLICT, "trip_changed"),
    (LocationNotFound, status.HTTP_422_UNPROCESSABLE_ENTITY, "location_not_found"),
    (NoRoute, status.HTTP_422_UNPROCESSABLE_ENTITY, "no_route"),
    (ProviderError, status.HTTP_502_BAD_GATEWAY, "provider_unavailable"),
    (DomainError, status.HTTP_400_BAD_REQUEST, "invalid_request"),
]


def error_response(
    http_status: int, code: str, message: str, details: dict[str, Any] | None = None
) -> Response:
    body: dict[str, Any] = {"code": code, "message": message}
    if details is not None:
        body["details"] = details
    return Response({"error": body}, status=http_status)


def handle_exception(exc: Exception, context: dict[str, Any]) -> Response | None:
    """DRF's `EXCEPTION_HANDLER`. Anything not listed here is a real bug and stays a 500."""
    for error_class, http_status, code in _DOMAIN_ERRORS:
        if isinstance(exc, error_class):
            details = {"provider": exc.provider} if isinstance(exc, ProviderError) else None
            return error_response(http_status, code, str(exc), details)

    if isinstance(exc, exceptions.ValidationError):
        detail: dict[str, Any] = (
            cast(dict[str, Any], exc.detail)
            if isinstance(exc.detail, dict)
            else {"non_field_errors": exc.detail}
        )
        return error_response(
            status.HTTP_400_BAD_REQUEST,
            "validation_error",
            "Some fields are not valid.",
            details=detail,
        )
    if isinstance(exc, Http404):
        return error_response(status.HTTP_404_NOT_FOUND, "not_found", "Not found.")

    response = exception_handler(exc, context)
    if response is not None and isinstance(exc, exceptions.APIException):
        codes = exc.get_codes()
        code = codes if isinstance(codes, str) else exc.default_code
        return error_response(response.status_code, str(code), str(exc.detail))
    return response
