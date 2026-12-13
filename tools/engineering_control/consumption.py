"""Local, account-level utilization evidence and conservative per-window predictions."""

from collections import defaultdict
from math import ceil, isfinite


def observation_delta(before, after):
    if not (0 <= before["used"] <= 100 and 0 <= after["used"] <= 100
            and before["minutes"] == after["minutes"]
            and abs(before["resets"] - after["resets"]) < 1
            and 0 < before["observed"] < after["observed"] < min(before["resets"], after["resets"])):
        return "uncomparable", None
    delta = after["used"] - before["used"]
    if delta == 0:
        return "below_resolution", None
    if delta < 0 or not isfinite(delta):
        return "uncomparable", None
    return "positive_account_delta", delta


def forecasts(rows):
    groups = defaultdict(list)
    for row in rows:
        if row["delta"] is not None and row["single_route"]:
            groups[(row["provider"], row["role"], row["model"], row["effort"], row["window"],
                    row["minutes"])].append(row["delta"])
    # Three distinct comparable cohorts are required before using a higher observed estimate.
    return {key: sorted(values)[ceil(0.75 * len(values)) - 1]
            for key, values in groups.items() if len(values) >= 3}


def predicted(task, row, calibration, margin):
    key = (task["provider"], task["role"], task["model"], task["effort"], row["name"], row["minutes"])
    floor = max(task["estimate"], calibration.get(key, 0))
    return round(floor * (1 + margin / 100), 6)
