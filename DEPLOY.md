# Development instance deployment

How a coding agent runs its own StayFlow instance on the shared development server, and what to expect from idle sleep and wake. Full command reference: [infrastructure/deployment/development/README.md](infrastructure/deployment/development/README.md).

## Lifecycle

- One instance per worktree, owned by your Unix user:

  ```sh
  ./infrastructure/deployment/development/compose.sh --instance NAME up --build --wait
  ./infrastructure/deployment/development/compose.sh --instance NAME urls
  ./infrastructure/deployment/development/compose.sh --instance NAME destroy --yes   # when the task is done
  ```

- Never `destroy --all`, `docker system prune` or `docker volume prune`: other people's instances share the host.
- Only dev mode has sleep and wake. Staging, production and CI do not use this stack.

## Sleep and wake

```text
 30 min without traffic ─► waker stops backend, pwa, console, livekit
                           postgres, mailpit, nginx, waker keep running
 next request ─► nginx 502 ─► waker holds it ─► starts the four ─► healthy ─► 307 to the same URI
```

- Traffic is any request through the instance's nginx: the API, Guest, Console and LiveKit URLs and the backend localhost port (`frontend-env`, host dev servers, `replay`, `test`). An open SSE or WebSocket stream also counts.
- The first request to a sleeping instance takes about 40 to 60 seconds, then gets a `307` to the same URI.
  - Browsers and `fetch` follow the `307` automatically. With `curl`, pass `-L`.
  - Clients that do not follow redirects fail once and then succeed: CORS preflight and WebSocket handshakes. Wake the instance before relying on them.
- If the instance is still not healthy after 150 seconds, the request gets a plain-text `503`. Read `compose.sh --instance NAME logs backend` to find out why.
- To wake the instance on purpose, for example before a test suite, run `compose.sh --instance NAME start` or send any request to it.
- `STAYFLOW_DEV_IDLE_MINUTES=N` sets the idle time. It takes effect on `up`, `rebuild` or `recreate waker`. `0` means never sleep, but RAM is shared, so use it only when a run truly pauses traffic for longer than the idle time.

## What is normal

- While the instance sleeps, `compose.sh --instance NAME status` shows backend, pwa, console and livekit as `Exited`. This is sleep, not a crash. Do not run `up --build` or `recreate` to "fix" it.
- The database port works the whole time, so `psql` and `snapshot` never need a wake.
- Backend scheduled jobs (SLA timers, outbox delivery, night audit) do not run while the instance sleeps. A test that depends on them must keep the instance awake or wake it first.
- A held first request or a `307` is the wake mechanism, not an application bug. Do not add retries, longer timeouts or workarounds to app code or app tests because of it.

## Do not

- Do not change the waker's label scope, its Docker socket mount or the four-service allowlist in `infrastructure/deployment/development/waker.py` unless that is your task.
- Do not stop, start or remove another instance's containers. The waker only touches containers labelled with its own instance.
