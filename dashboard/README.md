# Dashboard

A small FastAPI service next to the controller worker, plus a single-page frontend it serves.
It polls Temporal, keeps a SQLite copy of what it learns, and serves JSON and the page. The
page reads the copy, never Temporal directly, so it loads fast and keeps working (marked as
last known) when the controller or Temporal is down.

## Run it

On the central box, from the repo root (it imports `common.py`), after `uv sync`:

    uv run uvicorn dashboard.app:app --port 8000      # then open http://localhost:8000

Binds to loopback. There's no authentication yet and the refresh and update-check buttons act
on your hosts, so keep it on a network you trust or behind something that authenticates.

Settings (environment variables): `TEMPORAL_ADDRESS` (localhost:7233), `TEMPORAL_NAMESPACE`
(default), `DASHBOARD_DB` (dashboard.sqlite3), `POLL_INTERVAL_S` (15), `QUERY_TIMEOUT_S` (5),
`CONTROLLER_POLLER_MAX_AGE_S` (60). The service starts even if Temporal is down.

## Tests

    uv run pytest                                            # backend logic and host collectors, no Temporal needed
    node --test dashboard/frontend_tests/*.test.mjs          # frontend, no browser or npm install

The frontend tests use `frontend_tests/fixtures.json`, which is generated from the real
`Fleet.view()` so the JavaScript is tested against the payloads the API actually serves.
Regenerate it after changing the payload shape:

    uv run python -m dashboard.make_fixtures

## What the page shows

- **Fleet:** counts (each says how many hosts it covers), filter chips, and an overworld map.
  Each host is an island on a path. New hosts appear as new islands. Exactly one Red M and one
  Green L walk the map, using the active character set.
- **Host:** a brick panel with the system snapshot, OS, Docker containers, resource graphs, and
  updates. Green L peeks from a pipe in the container list; Red M stands by the snapshot.
  Offline hosts show a clear offline banner. OS/container update checks refresh hourly.
  Click a container to expand status and current → available version.
  The dashboard still polls Temporal every 15 seconds for display freshness; manual refresh and
  update-check actions run immediately. More than 10 pending packages collapse behind a toggle.
- **Control plane banner:** controller down, Temporal unreachable, starting, dashboard error,
  and the dashboard service itself being unreachable are separate states. In all of them, host
  status reads "Last known" with a time instead of claiming online or offline.
- Missing data is never drawn as zero or healthy: "not checked yet", "not tracked", "unknown"
  and "check failed" each have their own wording (see `normalize.py`).

## Endpoints

- `GET /` the page. `GET /static/*` its files.
- `GET /api/hosts`: control plane state, fleet totals, every host normalized, each with
  `meta.stale` and `meta.stale_reason`.
- `GET /api/hosts/{host}`: one host plus `pending_updates` with `age_days`.
- `GET /api/health`: control plane only.
- `GET /api/characters`: the character-set config (`static/characters/config.json`).
- `POST /api/poll`: poll Temporal now. The page uses it for Retry and to pick up fresh data
  after a signal.
- `POST /api/hosts/{host}/refresh` and `/check-updates`: send the signal. The response says
  whether it was `queued` (control plane degraded) or went to a running controller.

## Control plane states

`ok`, `controller_down`, `temporal_unreachable`, `starting`, `dashboard_error`. A host being
offline is never one of these: that's a successful query returning `offline`.

## Layout

| File | Job | Tested |
|---|---|---|
| `normalize.py` | snapshot to explicit UI states, fleet totals | pytest |
| `store.py`, `schema.sql` | SQLite copy, update aging rules | pytest |
| `service.py` | health classification, fan-out, API payloads | pytest, fake gateway |
| `static/render.js` | payload to HTML (pure, escapes everything) | node |
| `static/characters.js` | resolve the active sprite set and frame layout | node |
| `static/app.js` | fetching, routing, button actions, overworld animation | node, fake DOM |
| `static/characters/` | sprite sheets and `config.json` | visual |
| `gateway.py` | the only code that calls Temporal | no |
| `app.py` | HTTP routes | no |

## Behavior to know about

- After you click Refresh, the page waits about 4 seconds, asks the API to poll, and reloads.
  A host that's offline won't change, and a slow collection can miss the window; the next
  regular poll (every 10 seconds on the page) catches up. A proper fix is a Workflow Update
  that returns the fresh snapshot.
- Check for updates can run for minutes. The page says it started; results appear on later polls.

## Character sets

Sprites load from `/api/characters`. The default sheets are 3×2 grids of 320×416 frames:

| | col 0 | col 1 | col 2 |
|---|---|---|---|
| row 0 | idle front | side | walk 1 |
| row 1 | walk 2 | jump | pipe peek |

To add a set without code changes:

1. Create `dashboard/static/characters/<name>/` with `red-m.png` and `green-l.png` in that layout.
2. Add an entry under `sets` in `config.json` with `base`, `a`, and `b`.
3. Set `"characterSet"` to `<name>` and reload the page.

A set may override `sheet` if its frames differ. Keep both characters in every view: the
overworld draws each once, and a host panel draws each once.

## Not done yet

- Authentication.
- Approving updates from the page (the Update handler and an allowlisted activity).
- Removing a retired host (its row and workflow stay until you terminate it).
