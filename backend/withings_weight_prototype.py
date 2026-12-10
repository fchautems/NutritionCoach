"""Read-only Withings weight prototype. Transport is injected; no secrets or network here."""
from dataclasses import dataclass
from decimal import Decimal

MEASURE_URL = "https://wbsapi.withings.net/measure"

class WithingsSyncError(ValueError):
    """A failed or malformed batch; the caller must not advance its cursor."""

@dataclass(frozen=True)
class Weight:
    group_id: str
    measured_at: int
    modified_at: int
    kg: Decimal

def _integer(value, field):
    if type(value) is not int or value < 0:
        raise WithingsSyncError("Invalid " + field)
    return value

def _weights(body):
    groups = body.get("measuregrps")
    if not isinstance(groups, list):
        raise WithingsSyncError("Missing measurement groups")
    for group in groups:
        if not isinstance(group, dict) or not isinstance(group.get("measures"), list):
            raise WithingsSyncError("Invalid measurement group")
        entries = [m for m in group["measures"] if isinstance(m, dict) and m.get("type") == 1]
        if not entries:
            continue
        if len(entries) != 1:
            raise WithingsSyncError("Conflicting weights in one group")
        # Only actual measurements, not goals, and skip ambiguous/shared or deleted rows.
        # No removal is performed by this read-only prototype.
        if group.get("category", 1) != 1 or group.get("attrib", 0) not in (0, 4):
            continue
        item = entries[0]
        value = _integer(item.get("value"), "weight")
        unit = item.get("unit")
        if type(unit) is not int or not -9 <= unit <= 2:
            raise WithingsSyncError("Invalid weight scale")
        kg = Decimal(value).scaleb(unit)
        if kg <= 0 or kg > 500:
            raise WithingsSyncError("Weight out of range")
        gid = group.get("grpid")
        if type(gid) not in (int, str) or not str(gid).isascii() or not str(gid).isdecimal():
            raise WithingsSyncError("Missing measurement group ID")
        recorded = _integer(group.get("date"), "measurement time")
        updated = _integer(group.get("modified", recorded), "modified time")
        yield Weight(str(gid), recorded, updated, kg)

def fetch_weights(request, *, cursor=None, start=None, end=None, max_pages=250):
    """Return a complete batch and cursor; use the cursor only after durable local merge."""
    params = {"action": "getmeas", "meastypes": "1", "category": 1}
    if cursor is not None:
        if start is not None or end is not None:
            raise ValueError("An incremental read cannot use a date range")
        params["lastupdate"] = max(0, _integer(cursor, "cursor") - 1)
    elif start is not None and end is not None and _integer(start, "start") < _integer(end, "end"):
        params.update(startdate=start, enddate=end)
    else:
        raise ValueError("An initial read requires a valid date range")
    batch = {}
    seen_offsets = set()
    for _ in range(max_pages):
        payload = request(MEASURE_URL, params.copy())
        if not isinstance(payload, dict) or type(payload.get("status")) is not int or payload["status"] != 0:
            raise WithingsSyncError("Withings rejected the request")
        body = payload.get("body")
        if not isinstance(body, dict):
            raise WithingsSyncError("Invalid Withings response")
        for weight in _weights(body):
            existing = batch.get(weight.group_id)
            if existing is None or weight.modified_at > existing.modified_at:
                batch[weight.group_id] = weight
            elif weight.modified_at == existing.modified_at and weight != existing:
                raise WithingsSyncError("Conflicting measurement revisions")
        more = body.get("more", 0)
        if type(more) not in (int, bool) or more not in (0, 1):
            raise WithingsSyncError("Invalid pagination marker")
        if not more:
            rows = tuple(sorted(batch.values(), key=lambda w: (w.measured_at, w.group_id)))
            cursor_next = max((w.modified_at for w in rows), default=cursor or 0)
            return rows, max(cursor or 0, cursor_next)
        offset = _integer(body.get("offset"), "page offset")
        if offset in seen_offsets:
            raise WithingsSyncError("Repeated page offset")
        seen_offsets.add(offset)
        params["offset"] = offset
    raise WithingsSyncError("Pagination limit reached")
