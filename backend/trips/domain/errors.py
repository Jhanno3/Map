"""Domain errors. Pure Python: controllers map them to HTTP codes (contracts/api.md)."""


class DomainError(Exception):
    """A rule of the domain was broken by its input (for example a malformed profile)."""


class InvalidTransition(DomainError):
    """A trip status change that the lifecycle does not allow (HTTP 409 `invalid_transition`)."""
