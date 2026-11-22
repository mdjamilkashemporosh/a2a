# Contributing

Thanks for helping improve A2A Orchestrator. This repository is a reference
implementation of the wiring between LangGraph agents, the A2A protocol, and a
Next.js client. Contributions that make that wiring clearer, safer, or easier
to extend are welcome.

## Before you start

- Read the [README](README.md) for the architecture and scope.
- Security, persistence, multi-tenancy, and deployment are intentionally
  incomplete. If you want to work on one of those areas, open an issue first so
  the design can be discussed.
- Do not commit API keys, `.env` files, `node_modules`, build output, or
  generated caches.

## Development setup

Install dependencies in both packages:

```bash
cd agents && npm install
cd ../frontend && npm install
```

Start the agent server and frontend in separate terminals:

```bash
# Terminal 1
cd agents
npm run dev

# Terminal 2
cd frontend
npm run dev
```

Create `agents/.env` from `agents/.env.example` and fill in the required keys.
The frontend defaults to `http://localhost:4000`; set
`NEXT_PUBLIC_ORCHESTRATOR_URL` in `frontend/.env.local` if the agent server runs
elsewhere.

## Making changes

### Agents and API

- Specialist graphs live in `agents/src/` and expose a compiled LangGraph with a
  `messages` state.
- Register new agents in the `defs` array in `agents/src/a2a-server.ts` and add
  their `/a2a/<id>` URLs to `AGENT_URLS`.
- The browser API lives in `agents/src/api.ts`. Keep request schemas and SSE
  event names stable unless the change is intentional.
- If stream events or payloads change, update `agents/API.md` in the same pull
  request.

### Frontend

- The UI is in `frontend/components/`, with shared API types in
  `frontend/lib/`.
- Keep the visual language flat and restrained. Use the existing design tokens
  in `frontend/app/globals.css` rather than hard-coded colors.
- Preserve keyboard behavior: Enter sends, Shift+Enter inserts a newline, and
  Escape stops an active stream.

### Protocol and scope

- The orchestrator selects specialists from their Agent Card name, description,
  and skills. Prefer improving those descriptions over adding special-case
  routing logic.
- This project deliberately does not include authentication, persistence,
  multi-tenant state, or production deployment configuration. Do not describe
  those as provided unless they are actually implemented.

## Validation

Run the frontend checks:

```bash
cd frontend
npm run lint
npm run build
```

Type-check the agent entry points:

```bash
cd agents
npx tsc --noEmit --target es2022 --module nodenext --moduleResolution nodenext --esModuleInterop --skipLibCheck src/api.ts src/a2a-server.ts
```

There is no automated test suite yet. For behavior changes, smoke-test the
wiring:

```bash
curl http://localhost:4000/api/health
curl http://localhost:4000/api/agents
```

Then send a prompt from the UI and confirm the activity trace, streaming tokens,
and final answer. For agent changes, also call the relevant `/a2a/<id>` JSON-RPC
endpoint directly if the change affects the A2A boundary.

## Pull requests

- Keep changes focused and explain the behavior being changed.
- Include the commands you ran and the result.
- Mention any new environment variables or operational requirements.
- Update the README or `agents/API.md` when setup, endpoints, or the architecture
  changes.
- Avoid unrelated formatting churn.

## Security

This project is not hardened. Do not expose `/api/*` or `/a2a/*` publicly without
adding authentication, authorization, rate limiting, TLS, and secret management.
Never log API keys, bearer tokens, or sensitive user content.

## License

By contributing, you agree that your contributions are licensed under the
repository's [MIT License](LICENSE).
