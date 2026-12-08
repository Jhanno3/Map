"""Trip status transitions (data-model.md §1, FR-026 to FR-033) and the forward-only clock (R7)."""

from datetime import UTC, datetime, timedelta

import pytest

from trips.domain.errors import ClockRegression, DomainError, InvalidTransition
from trips.domain.lifecycle import (
    Command,
    can_auto_resume,
    close_pause,
    ensure_forward,
    next_status,
    open_pause,
)
from trips.domain.models import GeoPoint, PauseEvent, PauseTrigger, TripStatus

T0 = datetime(2026, 12, 8, 15, 0, tzinfo=UTC)
HERE = GeoPoint(39.7, -104.9)
PLANNED, DRIVING, PAUSED, BLOCKED, COMPLETED = (
    TripStatus.PLANNED,
    TripStatus.DRIVING,
    TripStatus.PAUSED,
    TripStatus.BLOCKED,
    TripStatus.COMPLETED,
)


@pytest.mark.parametrize(
    ("status", "command", "blocked", "expected"),
    [
        (PLANNED, Command.START, False, DRIVING),
        (DRIVING, Command.PAUSE, False, PAUSED),
        (DRIVING, Command.AUTO_PAUSE, False, PAUSED),
        (PAUSED, Command.RESUME, False, DRIVING),
        (PAUSED, Command.RESUME, True, BLOCKED),
        (PAUSED, Command.AUTO_RESUME, False, DRIVING),
        (PAUSED, Command.AUTO_RESUME, True, BLOCKED),
        (BLOCKED, Command.CHECK_AGAIN, False, DRIVING),
        (BLOCKED, Command.CHECK_AGAIN, True, BLOCKED),
        (DRIVING, Command.COMPLETE, False, COMPLETED),
        (DRIVING, Command.SELECT_ROUTE, False, DRIVING),
        (DRIVING, Command.POSITION, False, DRIVING),
        (PAUSED, Command.POSITION, False, PAUSED),
        (DRIVING, Command.REFRESH, False, DRIVING),
    ],
)
def test_allowed_transitions(
    status: TripStatus, command: Command, blocked: bool, expected: TripStatus
) -> None:
    assert next_status(status, command, blocked=blocked) is expected


ALLOWED = {
    Command.START: {PLANNED},
    Command.PAUSE: {DRIVING},
    Command.AUTO_PAUSE: {DRIVING},
    Command.RESUME: {PAUSED},
    Command.AUTO_RESUME: {PAUSED},
    Command.CHECK_AGAIN: {BLOCKED},
    Command.SELECT_ROUTE: {DRIVING},
    Command.POSITION: {DRIVING, PAUSED},
    Command.REFRESH: {DRIVING},
    Command.COMPLETE: {DRIVING},
}
INVALID = [
    (status, command)
    for command, allowed in ALLOWED.items()
    for status in TripStatus
    if status not in allowed
]


@pytest.mark.parametrize(("status", "command"), INVALID)
def test_every_other_transition_is_invalid(status: TripStatus, command: Command) -> None:
    with pytest.raises(InvalidTransition, match=status.value):
        next_status(status, command)


def test_invalid_transition_message_names_the_command() -> None:
    with pytest.raises(InvalidTransition, match="pause"):
        next_status(PLANNED, Command.PAUSE)


@pytest.mark.parametrize("command", [Command.START, Command.PAUSE, Command.COMPLETE])
def test_only_a_resume_can_end_blocked(command: Command) -> None:
    status = {Command.START: PLANNED}.get(command, DRIVING)
    with pytest.raises(DomainError, match="cannot block"):
        next_status(status, command, blocked=True)


def test_completed_is_final() -> None:
    for command in Command:
        with pytest.raises(InvalidTransition):
            next_status(COMPLETED, command)


# --- clock -----------------------------------------------------------------


def test_clock_may_stay_or_move_forward() -> None:
    ensure_forward(None, T0)
    ensure_forward(T0, T0)
    ensure_forward(T0, T0 + timedelta(seconds=1))


def test_clock_going_back_raises() -> None:
    with pytest.raises(ClockRegression, match="earlier"):
        ensure_forward(T0, T0 - timedelta(seconds=1))


# --- pause history (FR-036) --------------------------------------------------


def test_open_pause_records_start_point_and_trigger() -> None:
    pauses = open_pause((), T0, HERE, PauseTrigger.MANUAL)
    assert pauses == (PauseEvent(T0, None, HERE, PauseTrigger.MANUAL),)


def test_open_pause_refuses_a_second_open_pause() -> None:
    pauses = open_pause((), T0, HERE, PauseTrigger.AUTO)
    with pytest.raises(DomainError, match="already paused"):
        open_pause(pauses, T0, HERE, PauseTrigger.MANUAL)


def test_close_pause_sets_the_end_of_the_open_one_only() -> None:
    first = PauseEvent(T0, T0 + timedelta(minutes=5), HERE, PauseTrigger.MANUAL)
    later = T0 + timedelta(hours=1)
    pauses = close_pause(open_pause((first,), later, HERE, PauseTrigger.AUTO), later + timedelta(1))
    assert pauses[0] == first
    assert pauses[1].ended_at == later + timedelta(1)


def test_close_pause_without_an_open_one_raises() -> None:
    with pytest.raises(DomainError, match="no open pause"):
        close_pause((), T0)


def test_close_pause_cannot_end_before_it_started() -> None:
    with pytest.raises(DomainError, match="before"):
        close_pause(open_pause((), T0, HERE, PauseTrigger.MANUAL), T0 - timedelta(minutes=1))


def test_only_an_open_auto_pause_can_auto_resume() -> None:
    assert can_auto_resume(open_pause((), T0, HERE, PauseTrigger.AUTO))
    assert not can_auto_resume(open_pause((), T0, HERE, PauseTrigger.MANUAL))
    assert not can_auto_resume(())
    closed = close_pause(open_pause((), T0, HERE, PauseTrigger.AUTO), T0)
    assert not can_auto_resume(closed)
