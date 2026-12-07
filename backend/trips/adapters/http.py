"""Shared HTTP access for providers: timeouts, one retry, and failures as `ProviderError`.

Error messages never include the request URL, because Mapbox URLs carry the access token.
"""

from __future__ import annotations

from typing import Any

import httpx

from trips.domain.errors import ProviderError

DEFAULT_TIMEOUT = httpx.Timeout(10.0, connect=5.0)


class HttpClient:
    def __init__(self, provider: str, client: httpx.Client) -> None:
        self.provider = provider
        self._client = client

    def get(self, url: str, params: dict[str, str]) -> httpx.Response:
        """GET with one retry on a network error or a 5xx answer."""
        for attempt in (1, 2):
            try:
                response = self._client.get(url, params=params, timeout=DEFAULT_TIMEOUT)
            except httpx.HTTPError as error:
                if attempt == 2:
                    raise self.error(f"could not be reached ({type(error).__name__})") from None
                continue
            if response.status_code >= 500 and attempt == 1:
                continue
            return response
        raise AssertionError("unreachable")  # pragma: no cover

    def json(self, response: httpx.Response) -> Any:
        try:
            return response.json()
        except ValueError:
            raise self.error("returned a response that is not JSON") from None

    def error(self, problem: str) -> ProviderError:
        return ProviderError(self.provider, f"The {self.provider} provider {problem}.")
