# Which code each measurement ran from

First measurement (60 runs, four cases): commit 603c515, tag cases-frozen.
Open audit (15 runs, no case given): commit 0d6649d, tag audit-preregistered.

Changes between the two, from `git diff --stat cases-frozen audit-preregistered -- harness/`: `harness/q.py`, `harness/submit.py`, `harness/run_models.py`, `harness/summarise.py` and `harness/README.md`. In short:
- `q.py` and `submit.py` take an exclusive file lock around read, count and append, so parallel calls cannot pass the query or submission limit.
- In a run directory `submit.py` rejects `--dir`, `--cases` and any other option (the attempt is recorded, not counted as a submission).
- The answer normaliser uses ASCII whitespace and digits only, plus the no-break space as a separator.
- `q.py` opens the database through a quoted URI and sets a length limit on strings and blobs.
- `summarise.py` uses the refined audit rule (newlines inside a quoted argument are clean, a refused command does not taint a run), flags runs over the query or submission limit, and states how many runs each hypothesis counted as not correct.
- `run_models.py` gained the audit mode (`--cases audit`) and starts the nested `claude` without secret-looking environment variables (it records how many were dropped).

Changes after the open audit, from `git diff --stat audit-preregistered HEAD -- harness/ web/src/norm.ts` (run on the commit that added this file): `harness/summarise.py` (wall-clock, token and all-four-families columns and fields) and `web/src/norm.ts` (the page's normaliser follows the same ASCII rules as `harness/submit.py`). `q.py`, `submit.py` and `run_models.py` did not change. `harness/README.md` also changed (documentation only).

Every submission recorded in the first measurement grades the same under the current `harness/submit.py` as it did at the time (`tests/test_regrade.py`).
