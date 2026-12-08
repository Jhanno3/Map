"""TripLifecycle (T077): start, positions, pause, resume, alternatives, Blocked, check-again,
select-route, and the clock rules (R7, T081). Fakes for every port and a fixed clock."""

from collections.abc import Callable
from datetime import timedelta

import pytest

from trips.domain.errors import (
    ClockOutOfSync,
    ClockRegression,
    DomainError,
    InvalidTransition,
    RouteNotFound,
    TripChanged,
    TripNotFound,
)
from trips.domain.models import (
    METERS_PER_MILE,
    Knot,
    PauseTrigger,
    RiskLevel,
    Trip,
    TripStatus,
    UpdateReason,
)
from trips.domain.ranking import BLOCKED_ADVICE
from trips.services.trip_lifecycle import MAX_ATTEMPTS
from trips.tests.factories import DALLAS, DENVER
from trips.tests.services.lifecycle_kit import NOW, Kit, cmd, hours, kit

START = hours(1.5)  # 30 min after the planned departure


def started(k: Kit) -> Kit:
    k.lifecycle.start(k.trip_id, cmd(START, DALLAS.point, k.trip.recommendation.route_id))
    return k


# --- start (FR-027) ---------------------------------------------------------------------------


def test_start_drives_the_chosen_route_from_the_real_start_time() -> None:
    k = kit()
    chosen = k.trip.routes[1]

    response = k.lifecycle.start(k.trip_id, cmd(START, DALLAS.point, chosen.id))

    trip = k.trip
    assert response.status == "driving"
    assert trip.status is TripStatus.DRIVING
    assert trip.selected_route_id == chosen.id
    assert trip.schedule is not None
    assert trip.schedule.knots[0] == Knot(START, 0.0)
    update = trip.weather_updates[-1]
    assert update.reason is UpdateReason.START
    assert update.issued_at == START
    route = trip.active_route
    assert route is not None
    assert route.id == chosen.id
    assert route.checkpoints[0].eta == START
    assert all(c.weather_update_id == update.id for c in route.checkpoints)
    assert trip.anchor is not None
    assert trip.anchor.since == START
    assert trip.last_observed_at == START
    assert update.id in k.heatmaps.heatmaps  # a heatmap for every update


def test_start_without_a_route_uses_the_recommended_one() -> None:
    k = kit()
    k.lifecycle.start(k.trip_id, cmd(START))
    assert k.trip.selected_route_id == k.trip.recommendation.route_id


def test_start_twice_is_an_invalid_transition() -> None:
    k = started(kit())
    with pytest.raises(InvalidTransition, match="start a trip that is driving"):
        k.lifecycle.start(k.trip_id, cmd(START + timedelta(minutes=1)))


def test_start_on_an_unknown_route_is_refused() -> None:
    k = kit()
    with pytest.raises(RouteNotFound):
        k.lifecycle.start(k.trip_id, cmd(START, route_id="nope"))


def test_unknown_trip() -> None:
    with pytest.raises(TripNotFound):
        kit().lifecycle.pause("missing", cmd(START))


# --- the clock (R7, T081) ------------------------------------------------------------------


def test_time_never_goes_backwards() -> None:
    k = started(kit())
    with pytest.raises(ClockRegression):
        k.lifecycle.pause(k.trip_id, cmd(START - timedelta(seconds=1)))


def test_a_live_trip_must_be_close_to_the_server_clock() -> None:
    k = kit(clock_mode="live")
    with pytest.raises(ClockOutOfSync):
        k.lifecycle.start(k.trip_id, cmd(NOW + timedelta(minutes=6)))
    k.lifecycle.start(k.trip_id, cmd(NOW + timedelta(minutes=4)))
    assert k.trip.status is TripStatus.DRIVING


def test_a_simulated_trip_can_jump_ahead() -> None:
    k = kit()
    k.lifecycle.start(k.trip_id, cmd(NOW + timedelta(days=1)))
    assert k.trip.status is TripStatus.DRIVING


# --- pause and resume (FR-028, FR-031) -----------------------------------------------------------


def test_pause_records_a_manual_pause_where_the_truck_is() -> None:
    k = started(kit())
    here = k.route_point(60)

    k.lifecycle.pause(k.trip_id, cmd(START + timedelta(hours=1), here))

    trip = k.trip
    assert trip.status is TripStatus.PAUSED
    [pause] = trip.pauses
    assert pause.trigger is PauseTrigger.MANUAL
    assert pause.started_at == START + timedelta(hours=1)
    assert pause.ended_at is None
    assert trip.progress_meters == pytest.approx(60 * METERS_PER_MILE, rel=1e-3)


def test_pause_twice_is_invalid() -> None:
    k = started(kit())
    k.lifecycle.pause(k.trip_id, cmd(START + timedelta(minutes=5)))
    with pytest.raises(InvalidTransition):
        k.lifecycle.pause(k.trip_id, cmd(START + timedelta(minutes=6)))


def test_resume_re_times_and_re_forecasts_the_rest_from_the_resume() -> None:
    k = started(kit())
    paused_at, resumed_at = START + timedelta(hours=1), START + timedelta(hours=4)
    here = k.route_point(60)
    before = k.trip.active_route
    assert before is not None
    k.lifecycle.pause(k.trip_id, cmd(paused_at, here))
    k.sky.from_(resumed_at, 30.0)  # Moderate from then on

    response = k.lifecycle.resume(k.trip_id, cmd(resumed_at, here))

    trip = k.trip
    assert trip.status is TripStatus.DRIVING
    assert trip.pauses[0].ended_at == resumed_at
    assert trip.weather_updates[-1].reason is UpdateReason.RESUME
    after = trip.active_route
    assert after is not None
    assert after.id == before.id
    meters = 60 * METERS_PER_MILE
    for old, new in zip(before.checkpoints, after.checkpoints, strict=True):
        if old.mile * METERS_PER_MILE < meters:
            assert new == old  # passed: kept as driven
        else:
            assert new.eta >= resumed_at
            assert new.risk is not None
            assert new.risk.level is RiskLevel.MODERATE
    # the schedule holds still for the pause
    assert trip.schedule is not None
    held = [k for k in trip.schedule.knots if k.meters == pytest.approx(meters, rel=1e-3)]
    assert [h.at for h in held] == [paused_at, resumed_at]
    # every checkpoint ahead went from Low to Moderate, so all are flagged (FR-025j)
    ahead = [c for c in after.checkpoints if c.mile * METERS_PER_MILE >= meters]
    assert set(response.changed_checkpoints) == {f"{after.id}:{c.index}" for c in ahead}
    assert trip.alternatives_offered == ()  # Moderate is not enough for alternatives
    assert response.events == ()


def test_high_risk_ahead_after_a_resume_offers_3_alternatives_from_the_truck() -> None:
    k = started(kit())
    here = k.route_point(120)
    k.lifecycle.pause(k.trip_id, cmd(START + timedelta(hours=2), here))
    k.sky.from_(START + timedelta(hours=3), 38.0)  # 38 mph with 42,000 lb → Severe

    response = k.lifecycle.resume(k.trip_id, cmd(START + timedelta(hours=3), here))

    trip = k.trip
    assert trip.status is TripStatus.DRIVING
    assert "alternatives_offered" in response.events
    assert k.routing.from_elsewhere  # planned from the truck, not the origin
    assert len(trip.alternatives_offered) == 3
    current = trip.active_route
    assert current is not None
    for alternative in trip.alternatives_offered:
        assert alternative.generation == 1
        assert alternative.label.startswith("Alternative ")
        assert alternative.profile.line[0] == DALLAS.point  # the road driven is kept
        assert alternative.profile.line[-1] == DENVER.point
        passed = [c for c in current.checkpoints if c.mile < 120]
        assert alternative.checkpoints[: len(passed)] == tuple(passed)
    assert trip.alternatives_ranking  # eligible ones, best first
    assert [a.id for a in trip.alternatives_offered][: len(trip.alternatives_ranking)] == list(
        trip.alternatives_ranking
    )
    assert all(r.summary.rank is not None for r in response.alternatives)


def test_no_travel_ahead_and_no_eligible_alternative_blocks_the_trip() -> None:
    k = started(kit())
    here = k.route_point(120)
    k.lifecycle.pause(k.trip_id, cmd(START + timedelta(hours=2), here))
    k.sky.from_(START + timedelta(hours=3), 60.0)  # No Travel everywhere

    response = k.lifecycle.resume(k.trip_id, cmd(START + timedelta(hours=3), here))

    trip = k.trip
    assert trip.status is TripStatus.BLOCKED
    assert response.events == ("blocked", "alternatives_offered")
    assert trip.recommendation.blocked
    assert trip.recommendation.advice == BLOCKED_ADVICE
    assert trip.alternatives_ranking == ()


def test_check_again_unblocks_when_the_weather_clears() -> None:
    k = started(kit())
    here = k.route_point(120)
    k.lifecycle.pause(k.trip_id, cmd(START + timedelta(hours=2), here))
    k.sky.from_(START + timedelta(hours=3), 60.0)
    k.lifecycle.resume(k.trip_id, cmd(START + timedelta(hours=3), here))

    still = k.lifecycle.check_again(k.trip_id, cmd(START + timedelta(hours=4), here))
    assert still.status == "blocked"
    assert k.trip.weather_updates[-1].reason is UpdateReason.CHECK

    k.sky.from_(START + timedelta(hours=5), 10.0)
    cleared = k.lifecycle.check_again(k.trip_id, cmd(START + timedelta(hours=5), here))
    assert cleared.status == "driving"
    assert cleared.events == ()
    assert not k.trip.recommendation.blocked
    assert k.trip.recommendation.advice is None


def test_check_again_needs_a_blocked_trip() -> None:
    k = started(kit())
    with pytest.raises(InvalidTransition):
        k.lifecycle.check_again(k.trip_id, cmd(START + timedelta(minutes=1)))


# --- select-route (FR-032) -------------------------------------------------------------------


def offered(k: Kit) -> Kit:
    here = k.route_point(120)
    k.lifecycle.pause(k.trip_id, cmd(START + timedelta(hours=2), here))
    k.sky.from_(START + timedelta(hours=3), 38.0)
    k.lifecycle.resume(k.trip_id, cmd(START + timedelta(hours=3), here))
    return k


def test_switching_to_an_alternative_makes_it_the_trips_route() -> None:
    k = offered(started(kit()))
    chosen = k.trip.alternatives_offered[0]

    k.lifecycle.select_route(
        k.trip_id, cmd(START + timedelta(hours=3, minutes=1), route_id=chosen.id)
    )

    trip = k.trip
    assert trip.selected_route_id == chosen.id
    assert trip.active_route == chosen
    assert len(trip.routes) == 4
    assert trip.alternatives_offered == ()
    assert trip.schedule is not None
    assert trip.schedule.knots[0] == Knot(START, 0.0)  # the timeline still starts at the start
    assert trip.progress_meters == pytest.approx(120 * METERS_PER_MILE, rel=1e-3)


def test_keeping_the_current_route_dismisses_the_alternatives() -> None:
    k = offered(started(kit()))
    current = k.trip.active_route
    assert current is not None
    k.lifecycle.select_route(
        k.trip_id, cmd(START + timedelta(hours=3, minutes=1), route_id=current.id)
    )
    assert k.trip.alternatives_offered == ()
    assert k.trip.active_route == current


def test_selecting_a_route_that_was_not_offered_is_refused() -> None:
    k = offered(started(kit()))
    with pytest.raises(RouteNotFound):
        k.lifecycle.select_route(
            k.trip_id, cmd(START + timedelta(hours=3, minutes=1), route_id="nope")
        )


# --- positions: progress, auto-pause, auto-resume, arrival (FR-029, FR-030, R8) -------------


def test_a_position_moves_the_truck_forward_only() -> None:
    k = started(kit())
    k.lifecycle.observe_position(k.trip_id, cmd(START + timedelta(hours=1), k.route_point(60)))
    assert k.trip.progress_meters == pytest.approx(60 * METERS_PER_MILE, rel=1e-3)
    k.lifecycle.observe_position(k.trip_id, cmd(START + timedelta(hours=2), k.route_point(30)))
    assert k.trip.progress_meters == pytest.approx(60 * METERS_PER_MILE, rel=1e-3)


def test_a_position_needs_a_position() -> None:
    k = started(kit())
    with pytest.raises(DomainError, match="position is required"):
        k.lifecycle.observe_position(k.trip_id, cmd(START + timedelta(minutes=1)))


def test_positions_are_refused_before_the_start() -> None:
    k = kit()
    with pytest.raises(InvalidTransition):
        k.lifecycle.observe_position(k.trip_id, cmd(START, DALLAS.point))


def test_standing_still_over_an_hour_auto_pauses_from_when_the_truck_stopped() -> None:
    k = started(kit())
    stop = k.route_point(50)
    t = START + timedelta(minutes=50)
    for minutes in (0, 30, 60):
        quiet = k.lifecycle.observe_position(k.trip_id, cmd(t + timedelta(minutes=minutes), stop))
        assert quiet.events == ()

    response = k.lifecycle.observe_position(k.trip_id, cmd(t + timedelta(minutes=61), stop))

    assert response.events == ("auto_paused",)
    trip = k.trip
    assert trip.status is TripStatus.PAUSED
    [pause] = trip.pauses
    assert pause.trigger is PauseTrigger.AUTO
    assert pause.started_at == t


def test_moving_off_an_auto_pause_resumes_on_its_own() -> None:
    k = started(kit())
    stop, t = k.route_point(50), START + timedelta(minutes=50)
    k.lifecycle.observe_position(k.trip_id, cmd(t, stop))
    k.lifecycle.observe_position(k.trip_id, cmd(t + timedelta(minutes=61), stop))

    later = t + timedelta(minutes=90)
    response = k.lifecycle.observe_position(k.trip_id, cmd(later, k.route_point(53)))

    assert response.events[0] == "auto_resumed"
    trip = k.trip
    assert trip.status is TripStatus.DRIVING
    assert trip.pauses[0].ended_at == later
    assert trip.weather_updates[-1].reason is UpdateReason.RESUME


def test_a_manual_pause_waits_for_the_driver_even_if_the_truck_moves() -> None:
    k = started(kit())
    k.lifecycle.pause(k.trip_id, cmd(START + timedelta(minutes=30), k.route_point(30)))
    response = k.lifecycle.observe_position(
        k.trip_id, cmd(START + timedelta(hours=3), k.route_point(40))
    )
    assert response.events == ()
    assert k.trip.status is TripStatus.PAUSED


def test_reaching_the_destination_completes_the_trip() -> None:
    k = started(kit())
    response = k.lifecycle.observe_position(
        k.trip_id, cmd(START + timedelta(hours=11), DENVER.point)
    )
    assert response.events == ("completed",)
    assert k.trip.status is TripStatus.COMPLETED
    with pytest.raises(InvalidTransition):
        k.lifecycle.pause(k.trip_id, cmd(START + timedelta(hours=12)))


# --- edges of the alternatives ---------------------------------------------------------------


def test_no_road_from_the_truck_means_no_alternatives_and_blocked_on_no_travel() -> None:
    k = started(kit())
    k.routing.stranded = True
    here = k.route_point(120)
    k.lifecycle.pause(k.trip_id, cmd(START + timedelta(hours=2), here))
    k.sky.from_(START + timedelta(hours=3), 60.0)

    response = k.lifecycle.resume(k.trip_id, cmd(START + timedelta(hours=3), here))

    assert response.status == "blocked"
    assert response.events == ("blocked",)
    assert k.trip.alternatives_offered == ()


# --- overlapping commands (optimistic concurrency) ---------------------------------------------


def interleave(k: Kit, other: Callable[[], object], times: int = 1) -> None:
    """Run `other` (a second request) just before the next `times` saves of the first one."""
    save = k.trips.save
    left = [times]

    def racing_save(trip: Trip) -> None:
        if left[0] > 0:
            left[0] -= 1
            k.trips.save = save  # type: ignore[method-assign]
            other()
            k.trips.save = racing_save  # type: ignore[method-assign]
        save(trip)

    k.trips.save = racing_save  # type: ignore[method-assign]


def test_a_resume_that_loses_the_race_to_a_position_reruns_on_the_new_state() -> None:
    k = started(kit())
    here = k.route_point(60)
    paused_at, resumed_at = START + timedelta(hours=1), START + timedelta(hours=2)
    k.lifecycle.pause(k.trip_id, cmd(paused_at, here))
    reported_at = resumed_at + timedelta(minutes=5)  # the simulator kept reporting meanwhile
    interleave(k, lambda: k.lifecycle.observe_position(k.trip_id, cmd(reported_at, here)))

    response = k.lifecycle.resume(k.trip_id, cmd(resumed_at, here))

    trip = k.trip
    assert response.status == "driving"
    assert trip.status is TripStatus.DRIVING
    # run again on the reloaded trip: the driver's resume happens at the latest trip time
    assert trip.pauses[-1].ended_at == reported_at
    assert trip.last_observed_at == reported_at
    assert trip.revision == 5  # 5 saves: plan, start, pause, the position, the resume


def test_a_position_that_loses_the_race_to_a_resume_is_refused_not_saved_over_it() -> None:
    k = started(kit())
    here = k.route_point(60)
    paused_at, resumed_at = START + timedelta(hours=1), START + timedelta(hours=2)
    k.lifecycle.pause(k.trip_id, cmd(paused_at, here))
    reported_at = resumed_at - timedelta(minutes=5)  # read while Paused, written after the resume
    interleave(k, lambda: k.lifecycle.resume(k.trip_id, cmd(resumed_at, here)))

    with pytest.raises(ClockRegression):
        k.lifecycle.observe_position(k.trip_id, cmd(reported_at, here))

    assert k.trip.status is TripStatus.DRIVING  # the resume stands


def test_a_command_gives_up_after_three_lost_races() -> None:
    k = started(kit())
    here = k.route_point(60)
    at = [START + timedelta(hours=1)]

    def another_report() -> None:
        at[0] += timedelta(minutes=5)
        k.lifecycle.observe_position(k.trip_id, cmd(at[0], here))

    interleave(k, another_report, times=MAX_ATTEMPTS)

    with pytest.raises(TripChanged):
        k.lifecycle.pause(k.trip_id, cmd(START + timedelta(minutes=30), here))
    assert k.trip.status is TripStatus.DRIVING
