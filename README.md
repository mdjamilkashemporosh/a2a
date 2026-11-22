# A2A Orchestrator

A reference implementation of a multi-agent workspace. A LangGraph orchestrator
discovers specialist agents over the A2A protocol, delegates work to them, and
streams progress and Markdown output to a Next.js chat client.

This repository is infrastructure, not a finished product. It demonstrates the
wiring end to end: request, streaming, agent-to-agent delegation, protocol
translation, and rendering.

## Architecture

<img width="1330" height="1090" alt="image" src="https://github.com/user-attachments/assets/63180ef0-cb9c-46b7-abd2-81af2139a51f" />

The system runs as two processes:

1. **Agent server** (`agents/`): Express, LangGraph agents, A2A endpoints, and
   the browser-facing `/api` bridge.
2. **Web client** (`frontend/`): Next.js App Router client that consumes the SSE
   stream and renders the conversation.

### Components

| Path                         | Responsibility                                                         |
| ---------------------------- | ---------------------------------------------------------------------- |
| `agents/src/a2a-server.ts`   | Express server, Agent Cards, A2A JSON-RPC handlers, frontend API mount |
| `agents/src/api.ts`          | REST + SSE bridge for the browser                                      |
| `agents/src/orchestrator.ts` | Discovers agents and delegates through tool calls                      |
| `agents/src/discovery.ts`    | Fetches and caches Agent Cards from `AGENT_URLS`                       |
| `agents/src/a2a.ts`          | Minimal A2A JSON-RPC client                                            |
| `agents/src/researcher.ts`   | Web research graph using Tavily                                        |
| `agents/src/writer.ts`       | Draft + polish graph for Markdown reports                              |
| `agents/src/translator.ts`   | Translation graph                                                      |
| `agents/API.md`              | Frontend API contract, including SSE event shapes                      |
| `frontend/components/`       | Chat UI, sidebar, composer, messages, Markdown renderer                |
| `frontend/lib/api.ts`        | Typed API client and SSE parser                                        |

### Agents

| Agent          | What it does                                                   |
| -------------- | -------------------------------------------------------------- |
| `orchestrator` | Plans the request, selects tools, and delegates to specialists |
| `researcher`   | Runs targeted web searches and returns sourced findings        |
| `writer`       | Turns provided notes into a polished Markdown report           |
| `translator`   | Translates text while following the supplied instruction       |

The orchestrator never calls itself; it filters its own Agent Card URL out of
the discovered roster.

## Run the architecture

### Prerequisites

- Node.js 20 or newer
- npm
- A DeepSeek API key
- A Tavily API key for the researcher agent

### 1. Configure the agent server

```bash
cd agents
cp .env.example .env
```

Then edit `agents/.env`:

```bash
DEEPSEEK_API_KEY=sk-your-key
TAVILY_API_KEY=tvly-your-key

AGENT_URLS=http://localhost:4000/a2a/researcher,http://localhost:4000/a2a/writer,http://localhost:4000/a2a/translator

PORT=4000
PUBLIC_URL=http://localhost:4000
CORS_ORIGIN=http://localhost:3000
```

`AGENT_URLS` entries are JSON-RPC endpoints, not Agent Card URLs. Discovery
appends `/.well-known/agent-card.json` to each entry. `PUBLIC_URL` is embedded
in the Agent Cards and used to exclude the orchestrator from its own tool list.

| Variable                       | Required         | Default                    | Purpose                                                |
| ------------------------------ | ---------------- | -------------------------- | ------------------------------------------------------ |
| `DEEPSEEK_API_KEY`             | Yes              | —                          | LangGraph model access                                 |
| `TAVILY_API_KEY`               | Yes for research | —                          | Web search tool                                        |
| `AGENT_URLS`                   | Yes              | —                          | Comma-separated specialist A2A URLs                    |
| `PORT`                         | No               | `4000`                     | Agent server port                                      |
| `PUBLIC_URL`                   | No               | `http://localhost:${PORT}` | Public base URL used in Agent Cards                    |
| `CORS_ORIGIN`                  | No               | `*`                        | Comma-separated browser origins allowed to call `/api` |
| `NEXT_PUBLIC_ORCHESTRATOR_URL` | No               | `http://localhost:4000`    | Frontend's agent-server base URL                       |

### 2. Start the agent server

```bash
cd agents
npm install
npm run dev
```

This runs `tsx watch src/a2a-server.ts` on `http://localhost:4000`.

Useful endpoints:

| Endpoint                                    | Purpose                      |
| ------------------------------------------- | ---------------------------- |
| `GET /api/health`                           | Health check                 |
| `GET /api/agents`                           | Discovered specialist roster |
| `POST /api/chat`                            | Non-streaming chat           |
| `POST /api/chat/stream`                     | SSE chat stream              |
| `GET /a2a/<id>/.well-known/agent-card.json` | Agent Card                   |
| `POST /a2a/<id>`                            | A2A JSON-RPC endpoint        |

See [`agents/API.md`](agents/API.md) for the full frontend API contract.

### 3. Start the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. The client defaults to
`http://localhost:4000`. To point it elsewhere, create `frontend/.env.local`:

```bash
NEXT_PUBLIC_ORCHESTRATOR_URL=https://your-agent-server.example.com
```

This value is read at build time, so restart or rebuild the frontend after
changing it. If the frontend runs on a different origin, add that origin to
`CORS_ORIGIN` in `agents/.env`.

From the repository root, after installing dependencies in both packages, you
can start each process with:

```bash
npm run dev:agents
npm run dev:frontend
```

### 4. Verify the wiring

```bash
curl http://localhost:4000/api/health
curl http://localhost:4000/api/agents
```

Then open the UI and send a request. A research request that produces a report
should show activity steps such as:

```text
Calling ask_researcher_agent
Calling ask_writer_agent
```

### Production build

The frontend has a standard production build:

```bash
cd frontend
npm run build
npm run start
```

The agent server is a development entry point (`tsx watch`). Running it in
production, adding process supervision, and configuring TLS/reverse proxying
are intentionally out of scope.

## Troubleshooting

- **No agents discovered:** `AGENT_URLS` must list the specialists' JSON-RPC
  endpoints, and the agent server must be running. Discovery fetches
  `<url>/.well-known/agent-card.json`.
- **The browser shows Offline:** check `curl http://localhost:4000/api/health`
  and confirm `NEXT_PUBLIC_ORCHESTRATOR_URL` points at the agent server.
- **CORS errors in the browser:** add the exact frontend origin, including
  scheme and port, to `CORS_ORIGIN`.
- **Model or search failures:** verify `DEEPSEEK_API_KEY` and
  `TAVILY_API_KEY`, then check the agent server logs.
- **A new specialist does not appear:** restart discovery or wait for the
  30-second cache to expire, then refresh the roster in the UI.

## Extending with a specialist

1. Add a LangGraph in `agents/src/` that accepts a `messages` state.
2. Register the graph in `defs` inside `agents/src/a2a-server.ts` with an
   `AgentSkill` that describes when it should be used.
3. Add the new `/a2a/<id>` endpoint to `AGENT_URLS`.
4. Restart the agent server. Discovery is cached for 30 seconds; once the
   cache expires, the refresh button in the UI reloads the roster.

The orchestrator builds its tools from the discovered Agent Cards, so no
translator or orchestrator code change is required for a new specialist. The
new card's name, description, and skill text are what guide model selection.

## Repository layout

```text
.
├── agents/       Express + LangGraph + A2A agent server and /api bridge
│   ├── src/
│   └── API.md
├── frontend/     Next.js chat client
│   ├── app/
│   ├── components/
│   └── lib/
├── CONTRIBUTING.md
├── LICENSE
└── README.md
```

## Scope

This repository is base infrastructure. It shows how the pieces connect, and it
does that part end to end: request, stream, delegation, and rendering.
Everything past that point is intentionally left to you.

### Handled here

- Two-process wiring between the LangGraph agent server and the Next.js client.
- Protocol translation in both directions:
  - LangGraph stream output to A2A task, status, and artifact events.
  - LangGraph stream output to browser SSE events (`meta`, `step`, `token`,
    `done`, `error`).
- A streaming chat UI with Markdown rendering, an activity trace, stop control,
  local conversation persistence, and light/dark themes.
- Tool-based delegation: the orchestrator chooses a discovered specialist
  (`researcher`, `writer`, or `translator`) based on its Agent Card.
- Agent extension through discovery without changing the orchestrator: add a
  specialist's JSON-RPC URL to `AGENT_URLS`.

### Left to you — intentionally skipped

These are deliberate gaps in the reference implementation, not accidental
omissions. Readiness is a rough production-readiness estimate, not a
code-quality score.

#### Persistence & state

`InMemoryTaskStore` means tasks vanish on restart. Conversation history lives
only in `localStorage`. There is no server-side thread store, so there is no
multi-device sync, resumption, or audit trail.

**Why this is skipped:** persistence is not a single decision. It depends on
whether you need threads, checkpoints, audit logs, retention, or compliance, and
the right store differs for each. Choosing Postgres, Redis, an event log, or
LangGraph checkpointing here would turn a wiring reference into an opinionated
application. The follow-up project will compare those approaches.

#### Production readiness

There is no Docker, TLS, process manager, observability, or token/cost tracking.
The agent server is literally `tsx watch`, a development entry point.

**Why this is skipped:** deployment is platform-specific. A container, VM,
serverless function, or managed platform each brings different assumptions about
networking, secrets, scaling, and observability. Keeping this repository as a
local development entry point keeps it portable. The follow-up project will show
several deployment and observability setups.

#### Multi-user / concurrency

The design assumes a single process, with no tenant isolation, per-user state,
or queueing. It is fine for a demo and unusable for anything shared.

**Why this is skipped:** multi-tenancy and concurrency are product and security
decisions, not protocol details. Authentication, tenant boundaries, per-user
queues, worker pools, and rate limits need to be designed together. A
single-process demo is enough to demonstrate request, streaming, delegation, and
rendering; the follow-up project will explore the alternative architectures.

#### Additional gaps

- **Security.** There is no authentication, authorization, session handling,
  CSRF protection, rate limiting, or secret rotation. `/api/*` and `/a2a/*` are
  unauthenticated. The frontend API validates request shape with zod, but that
  is not a security boundary. Secure this before exposing it.
  **Why this is skipped:** authentication and tenant isolation are
  application-specific; a token auth stub would be easy to mistake for a secure
  default.
- **Free-form generative UI.** The UI is fixed to chat messages, activity steps,
  and Markdown. Agents cannot emit a UI specification of their own.
  **Why this is skipped:** it requires a component catalog and a versioned
  UI-schema contract; chat and Markdown keep the reference focused on streaming
  and delegation.

#### Planned follow-up

A separate project (inshaAllah) will explain how these areas can be implemented
in different ways, including server-side thread stores, checkpointing, audit
logs, containerized or serverless deployment, TLS and reverse proxies, tracing,
token accounting, authentication, tenant isolation, and queue-based execution.
This repository will remain the minimal reference for the wiring.

Treat this as a reference for the wiring, not as something to expose unchanged.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md). Keep changes focused, do not commit
secrets, and update the API contract when stream events change.

## License

MIT. See [`LICENSE`](LICENSE).
