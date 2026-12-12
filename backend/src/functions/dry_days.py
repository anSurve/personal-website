"""Dry Days: a per-user record of alcohol-free days, used by apps/dry-days.

Stored in the progress table under app "dry-days" as a map of
YYYY-MM-DD -> "dry" | "drank". Money is worked out in the browser (a fixed
amount per day), so only the day's status is kept here.

GET  -> {"start": "2026-12-07", "days": {...}, "updatedAt": ...}
PUT  {"changes": {"2026-12-08": "dry", "2026-12-09": null}}
     null clears a day. Each day is written on its own path in the item, so
     two devices saving different days at once never overwrite each other.
"""

import json
import re
from datetime import date, datetime, timedelta, timezone

from lib.response import response

APP = "dry-days"
START = date(2026, 12, 7)
STATUSES = {"dry", "drank"}
ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MAX_CHANGES = 62


def _output(item):
    return {
        "start": START.isoformat(),
        "days": dict(item.get("days") or {}),
        "updatedAt": item.get("updatedAt"),
    }


def _check_day(day_id):
    if not isinstance(day_id, str) or not ISO_DATE.match(day_id):
        raise ValueError("days must be YYYY-MM-DD dates")
    try:
        day = date.fromisoformat(day_id)
    except ValueError:
        raise ValueError(f"{day_id} is not a real date")
    # The browser decides what "today" is in the person's own time zone, which
    # can be up to a day ahead of UTC.
    latest = datetime.now(timezone.utc).date() + timedelta(days=1)
    if day < START or day > latest:
        raise ValueError(f"days must be between {START.isoformat()} and today")


def handle(event, table, key):
    if event.get("httpMethod") == "GET":
        try:
            return response(200, _output(table.get_item(Key=key).get("Item") or {}))
        except Exception as err:
            print(f"Error reading dry days: {err}")
            return response(500, {"message": "Failed to load your days"})

    try:
        body = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return response(400, {"message": "Invalid JSON"})
    changes = body.get("changes") if isinstance(body, dict) else None
    if not isinstance(changes, dict) or not changes or len(changes) > MAX_CHANGES:
        return response(400, {"message": f"changes must map 1 to {MAX_CHANGES} days to dry, drank or null"})
    try:
        for day_id, status in changes.items():
            _check_day(day_id)
            if status is not None and status not in STATUSES:
                raise ValueError("each day must be dry, drank or null")
    except ValueError as err:
        return response(400, {"message": str(err)})

    now = datetime.now(timezone.utc).isoformat()
    try:
        # Make sure the item and its days map exist before writing into the map.
        table.update_item(
            Key=key,
            UpdateExpression="SET #days = if_not_exists(#days, :empty), updatedAt = :now",
            ExpressionAttributeNames={"#days": "days"},
            ExpressionAttributeValues={":empty": {}, ":now": now},
        )
        names = {"#days": "days"}
        values = {":now": now}
        sets, removes = ["updatedAt = :now"], []
        for i, (day_id, status) in enumerate(changes.items()):
            names[f"#d{i}"] = day_id
            if status is None:
                removes.append(f"#days.#d{i}")
            else:
                values[f":s{i}"] = status
                sets.append(f"#days.#d{i} = :s{i}")
        expression = "SET " + ", ".join(sets) + (" REMOVE " + ", ".join(removes) if removes else "")
        item = table.update_item(
            Key=key,
            UpdateExpression=expression,
            ExpressionAttributeNames=names,
            ExpressionAttributeValues=values,
            ReturnValues="ALL_NEW",
        )["Attributes"]
    except Exception as err:
        print(f"Error saving dry days: {err}")
        return response(500, {"message": "Failed to save"})
    return response(200, _output(item))
