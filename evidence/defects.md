# Defect ledger (append-only)

Every builder logs a defect **before** fixing it (sub-spec §8.2, "preserve findings before fixing code"). Never edit or delete a row; add a new row that supersedes it.

| ID | Found in | Minimized trace / seed | Violated invariant | Expected | Actual | Class (core bug / wrong requirement / mock-model drift / abstraction gap) | Fix commit | Recheck |
|---|---|---|---|---|---|---|---|---|
