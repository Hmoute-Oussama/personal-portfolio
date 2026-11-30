import hashlib
import math
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.core.config import Settings


@dataclass(frozen=True)
class AvailabilityView:
    start_at: datetime
    end_at: datetime
    time_zone: str
    interval_minutes: int
    codes: str


@dataclass(frozen=True)
class BookableSlot:
    slot_id: str
    start_at: datetime
    end_at: datetime
    time_zone: str
    label: str


def _ceil_alignment(value: datetime, origin: datetime, minutes: int) -> datetime:
    elapsed = (value - origin).total_seconds() / 60
    steps = math.ceil(elapsed / minutes)
    return origin + timedelta(minutes=steps * minutes)


def derive_bookable_slots(
    view: AvailabilityView,
    preferred_windows: list[tuple[datetime, datetime]],
    *,
    duration_minutes: int,
    display_time_zone: str,
    request_id: str,
    settings: Settings,
) -> list[BookableSlot]:
    owner_zone = ZoneInfo(settings.graph_time_zone)
    display_zone = ZoneInfo(display_time_zone)
    working_days = {int(day) for day in settings.graph_working_days.split(",")}
    working_start = time.fromisoformat(settings.graph_working_hours_start)
    working_end = time.fromisoformat(settings.graph_working_hours_end)
    alignment = settings.graph_slot_alignment_minutes
    duration = timedelta(minutes=duration_minutes)
    slots: list[BookableSlot] = []
    seen: set[tuple[datetime, datetime]] = set()

    for window_start, window_end in preferred_windows:
        local_start = window_start.astimezone(owner_zone)
        local_end = window_end.astimezone(owner_zone)
        current_date = local_start.date()
        last_date = local_end.date()
        while current_date <= last_date:
            if current_date.weekday() in working_days:
                day_start = datetime.combine(current_date, working_start, tzinfo=owner_zone)
                day_end = datetime.combine(current_date, working_end, tzinfo=owner_zone)
                interval_start = max(local_start, day_start)
                interval_end = min(local_end, day_end)
                candidate = _ceil_alignment(interval_start, day_start, alignment)
                while candidate + duration <= interval_end:
                    candidate_end = candidate + duration
                    utc_start = candidate.astimezone(UTC)
                    utc_end = candidate_end.astimezone(UTC)
                    start_index = math.floor(
                        (utc_start - view.start_at).total_seconds() / 60 / view.interval_minutes
                    )
                    end_index = (
                        math.ceil(
                            (utc_end - view.start_at).total_seconds() / 60 / view.interval_minutes
                        )
                        - 1
                    )
                    if (
                        start_index >= 0
                        and end_index < len(view.codes)
                        and view.codes[start_index : end_index + 1]
                        and set(view.codes[start_index : end_index + 1]) == {"0"}
                        and (utc_start, utc_end) not in seen
                    ):
                        seen.add((utc_start, utc_end))
                        slot_id = hashlib.sha256(
                            f"{request_id}:{utc_start.isoformat()}:{utc_end.isoformat()}".encode()
                        ).hexdigest()[:16]
                        display_start = utc_start.astimezone(display_zone)
                        display_end = utc_end.astimezone(display_zone)
                        label = (
                            f"{display_start.strftime('%a, %b %d, %Y, %I:%M %p')} – "
                            f"{display_end.strftime('%I:%M %p')} ({display_time_zone})"
                        )
                        slots.append(
                            BookableSlot(
                                slot_id=slot_id,
                                start_at=utc_start,
                                end_at=utc_end,
                                time_zone=display_time_zone,
                                label=label,
                            )
                        )
                        if len(slots) >= settings.meeting_max_slots:
                            return slots
                    candidate += timedelta(minutes=alignment)
            current_date += timedelta(days=1)
    return slots


def slot_is_currently_free(view: AvailabilityView, start_at: datetime, end_at: datetime) -> bool:
    start_index = math.floor(
        (start_at - view.start_at).total_seconds() / 60 / view.interval_minutes
    )
    end_index = math.ceil((end_at - view.start_at).total_seconds() / 60 / view.interval_minutes) - 1
    if start_index < 0 or end_index >= len(view.codes):
        return False
    codes = view.codes[start_index : end_index + 1]
    return bool(codes) and set(codes) == {"0"}
