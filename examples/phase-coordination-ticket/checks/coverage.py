"""Bind each observation to its actual textContent return in the single Playwright trace."""
import json
import sys
import zipfile
from pathlib import Path

out = Path(sys.argv[1])
rows = json.loads((out / "readbacks.json").read_text())
with zipfile.ZipFile(out / "trace.zip") as archive:
    events = [json.loads(line) for name in archive.namelist() if name.endswith(".trace")
              for line in archive.read(name).splitlines()]
reads = [event for event in events if event.get("type") == "before" and event.get("method") == "textContent"]
returns = {event["callId"]: event for event in events if event.get("type") == "after"}
for row, event in zip(rows, reads, strict=True):
    step = event["callId"]
    read = returns[step]
    if event["params"]["selector"] != row["selector"] or read.get("error") or read["result"]["value"] != row["observed"]:
        raise ValueError("Trace read differs from observation on " + row["id"])
    row["steps"] = [step]
    row["valueStep"] = step
    del row["expected"]
(out / "coverage.json").write_text(json.dumps(rows, indent=2))
