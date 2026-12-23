#!/usr/bin/env python3
"""Cut the published excerpt out of the full chamber log (test3.csv, not in this repo).

python3 extract-log.py path/to/test3.csv

Writes data.json beside this file and the downloadable recovery CSV. The site
only uses those two files; this script is here so the numbers can be rederived.
"""
import csv
import json
import statistics
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent

rows = []
for raw in csv.reader(open(sys.argv[1])):
    try:
        host, ms, vswr, _, _, m1, m2, matched = map(float, raw)
    except ValueError:
        continue  # header, and one line garbled on the serial link
    rows.append(dict(host=host, ms=int(ms), vswr=vswr, m1=m1, m2=m2, matched=int(matched)))

t0 = rows[0]["host"]
minute = lambda row: (row["host"] - t0) / 60

# The controller restarted while the logger was still open, so device time jumps
# back. The last restart starts the lit session.
start = max(i for i in range(1, len(rows)) if rows[i]["ms"] < rows[i - 1]["ms"])
before, lit = rows[:start], rows[start:]
end = next(i for i, row in enumerate(lit) if not 1 <= row["vswr"] < 4)
after, lit = lit[end:], lit[:end]

# The two jumps: matched drops while lit, after a long rest.
upsets = [i for i in range(1, len(lit)) if lit[i - 1]["matched"] and not lit[i]["matched"] and minute(lit[i]) > 20]
events = []
for i in upsets:
    done = next(j for j in range(i, len(lit)) if lit[j]["matched"])
    zero = lit[i]["ms"]
    window = [r for r in lit if -200 <= r["ms"] - zero <= lit[done]["ms"] - zero + 250]
    events.append(dict(
        minute=round(minute(lit[i]), 2),
        recoveryMs=lit[done]["ms"] - zero,
        readings=done - i,
        peak=max(r["vswr"] for r in lit[i:done]),
        samples=[[r["ms"] - zero, r["vswr"], r["m1"], r["m2"]] for r in window],
    ))

# The long rest: the longest stretch with neither motor moving.
runs, first = [], 0
for i in range(1, len(lit) + 1):
    if i == len(lit) or (lit[i]["m1"], lit[i]["m2"]) != (lit[first]["m1"], lit[first]["m2"]):
        runs.append((lit[i - 1]["ms"] - lit[first]["ms"], first, i - 1))
        first = i
_, a, b = max(runs)
rest = [r for r in lit[a:b + 1] if r["matched"]]  # stop at the jump, before the first new move
over = max(i for i, r in enumerate(rest) if r["vswr"] < 1.2)
noise = [statistics.pstdev(r["vswr"] for r in rest[i:i + 60]) for i in range(0, len(rest) - 60, 60)
         if rest[i + 59]["ms"] - rest[i]["ms"] < 1100]

buckets = {}
for row in lit:
    buckets.setdefault(int((row["host"] - t0) // 10), []).append(row["vswr"])

first_match = next(i for i, r in enumerate(lit) if r["vswr"] < 1.2)
data = dict(
    date="2026-04-29",
    unlit=dict(
        readings=len(before),
        negative=sum(r["vswr"] < 0 for r in before),
        negativeFlaggedMatched=sum(r["vswr"] < 0 and r["matched"] == 1 for r in before),
        median=round(statistics.median(r["vswr"] for r in before), 2),
        lastMinute=round(minute(before[-1]), 2),
    ),
    lit=dict(startMinute=round(minute(lit[0]), 2), endMinute=round(minute(lit[-1]), 2),
             minutes=round((lit[-1]["ms"] - lit[0]["ms"]) / 60000, 1),
             first=lit[0]["vswr"], last=lit[-1]["vswr"], afterLast=[r["vswr"] for r in after[:2]],
             firstMatchSeconds=round((lit[first_match]["ms"] - lit[0]["ms"]) / 1000, 1)),
    rest=dict(startMinute=round(minute(rest[0]), 2), endMinute=round(minute(rest[-1]), 2),
              minutes=round((rest[-1]["ms"] - rest[0]["ms"]) / 60000, 1),
              low=min(r["vswr"] for r in rest), high=max(r["vswr"] for r in rest),
              minutesOver=round((rest[-1]["ms"] - rest[over]["ms"]) / 60000, 1),
              secondNoise=round(statistics.median(noise), 5)),
    endMinute=round(minute(rows[-1]), 2),
    # minute, lowest, median and highest reading of each 10 s; how many readings
    overview=[[round((k + .5) / 6, 2), round(min(v), 3), round(statistics.median(v), 3), round(max(v), 3), len(v)]
              for k, v in sorted(buckets.items())],
    events=events,
)
text = json.dumps(data, separators=(",", ":"))
(HERE / "data.json").write_text(text + "\n")

print(json.dumps({k: v for k, v in data.items() if k not in ("overview", "events")}, indent=1))
print([{k: v for k, v in e.items() if k != "samples"} | {"n": len(e["samples"])} for e in events], len(text))
dense = next(b for b in data["overview"] if b[4] > 500)
print("dense from minute", dense[0])
