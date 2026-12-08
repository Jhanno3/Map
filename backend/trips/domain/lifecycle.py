"""Trip status transitions (data-model.md §1, FR-026 to FR-033), the forward-only clock (R7) and the
pause history (FR-036). Pure: the services decide *when* a command happens, this decides if it may.

    PLANNED ─start─▶ DRIVING ─(auto-)pause─▶ PAUSED ─(auto-)resume─▶ DRIVING | BLOCKED
                        │                            BLOCKED ─check-again─▶ DRIVING | BLOCKED
                        └─ within 1 mile of the destination ─▶ COMPLETED
"""

from __future__ import annotations

from dataclasses import replace
from datetime import datetime
from enum import Enum

from trips.domain.errors import ClockRegression, DomainError, InvalidTransition
from trips.domain.models import GeoPoint, PauseEvent, PauseTrigger, TripStatus


class Command(Enum):
    START = "start"
    PAUSE = "pause"
    AUTO_PAUSE = "auto-pause"
    RESUME = "resume"
    AUTO_RESUME = "auto-resume"
    CHECK_AGAIN = "check-again"
    SELECT_ROUTE = "select-route"
    POSITION = "position"
    REFRESH = "refresh"
    COMPLETE = "complete"


_P, _D, _PA, _B = TripStatus.PLANNED, TripStatus.DRIVING, TripStatus.PAUSED, TripStatus.BLOCKED

# The statuses each command may run from.
_ALLOWED: dict[Command, frozenset[TripStatus]] = {
    Command.START: frozenset({_P}),
    Command.PAUSE: frozenset({_D}),
    Command.AUTO_PAUSE: frozenset({_D}),
    Command.RESUME: frozenset({_PA}),
    Command.AUTO_RESUME: frozenset({_PA}),
    Command.CHECK_AGAIN: frozenset({_B}),
    Command.SELECT_ROUTE: frozenset({_D}),
    Command.POSITION: frozenset({_D, _PA}),
    Command.REFRESH: frozenset({_D}),
    Command.COMPLETE: frozenset({_D}),
}

# Where a command leads; None keeps the current status.
_TARGET: dict[Command, TripStatus | None] = {
    Command.START: _D,
    Command.PAUSE: _PA,
    Command.AUTO_PAUSE: _PA,
    Command.RESUME: _D,
    Command.AUTO_RESUME: _D,
    Command.CHECK_AGAIN: _D,
    Command.SELECT_ROUTE: None,
    Command.POSITION: None,
    Command.REFRESH: None,
    Command.COMPLETE: TripStatus.COMPLETED,
}

# The commands that re-evaluate the rest of the trip, so may find it blocked (FR-033).
_CAN_BLOCK = frozenset({Command.RESUME, Command.AUTO_RESUME, Command.CHECK_AGAIN})


def next_status(status: TripStatus, command: Command, *, blocked: bool = False) -> TripStatus:
    """The status after `command`; `blocked` = the re-evaluation found No Travel and no way out."""
    if status not in _ALLOWED[command]:
        raise InvalidTransition(f"Cannot {command.value} a trip that is {status.value}.")
    if blocked:
        if command not in _CAN_BLOCK:
            raise DomainError(f"{command.value} cannot block a trip.")
        return TripStatus.BLOCKED
    return _TARGET[command] or status


def ensure_forward(last: datetime | None, observed_at: datetime) -> None:
    """Trip time only moves forward: a command observed before the last one is refused."""
    if last is not None and observed_at < last:
        raise ClockRegression(
            f"observed_at {observed_at.isoformat()} is earlier than the last one, "
            f"{last.isoformat()}."
        )


def open_pause(
    pauses: tuple[PauseEvent, ...], at: datetime, point: GeoPoint, trigger: PauseTrigger
) -> tuple[PauseEvent, ...]:
    if pauses and pauses[-1].ended_at is None:
        raise DomainError("The trip is already paused.")
    return (*pauses, PauseEvent(started_at=at, ended_at=None, point=point, trigger=trigger))


def close_pause(pauses: tuple[PauseEvent, ...], at: datetime) -> tuple[PauseEvent, ...]:
    if not pauses or pauses[-1].ended_at is not None:
        raise DomainError("There is no open pause to end.")
    last = pauses[-1]
    if at < last.started_at:
        raise DomainError("A pause cannot end before it started.")
    return (*pauses[:-1], replace(last, ended_at=at))


def can_auto_resume(pauses: tuple[PauseEvent, ...]) -> bool:
    """Only an automatic pause ends on its own; a manual one waits for the driver (FR-030)."""
    return bool(pauses) and pauses[-1].ended_at is None and pauses[-1].trigger is PauseTrigger.AUTO
