"""Domain errors, shared by every layer. Controllers map them to HTTP codes (contracts/api.md)."""


class DomainError(Exception):
    """A rule of the domain was broken by its input (for example a malformed profile)."""


class InvalidTransition(DomainError):
    """A trip status change that the lifecycle does not allow (HTTP 409 `invalid_transition`)."""


class ClockRegression(DomainError):
    """A command's `observed_at` is earlier than the trip's last one (409 `clock_regression`)."""


class ClockOutOfSync(DomainError):
    """A live trip's `observed_at` is more than 5 min from server time (409 `clock_out_of_sync`)."""


class TripChanged(DomainError):
    """The trip was saved by another request after this one read it (409 `trip_changed`)."""


class TripNotFound(DomainError):
    """No trip has the requested id (HTTP 404 `not_found`)."""


class RouteNotFound(DomainError):
    """The trip has no such route, or none of its offered alternatives (HTTP 404 `not_found`)."""


class HeatmapNotFound(DomainError):
    """The trip or weather update has no heatmap (HTTP 404 `not_found`)."""


class NoRoute(DomainError):
    """The routing provider found no drivable route between the places (HTTP 422 `no_route`)."""


class LocationNotFound(DomainError):
    """Geocoding found nothing for the text (HTTP 422 `location_not_found`)."""


class ProviderError(DomainError):
    """A routing, geocoding or weather provider failed (HTTP 502 `provider_unavailable`).

    The app never replaces the missing data with invented values.
    """

    def __init__(self, provider: str, message: str) -> None:
        super().__init__(message)
        self.provider = provider
