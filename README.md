# jev-lab

Typed-decision model experiments (System One style: the model answers typed questions with calibrated probabilities, code makes the decision).

## Layout

- `eval/` — evaluation scripts and typed question sets (choice / yes-no / score)
- `webapp/` — local review web UI and server (`server.py`)

## Run

1. Start a local Kev-compatible model server on `http://127.0.0.1:8009/v1/systemone`.
2. From `webapp/`, run `python3 server.py` and open `http://127.0.0.1:8010/`.
