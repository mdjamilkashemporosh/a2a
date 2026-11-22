# Frontend API

The existing A2A server exposes a small REST + SSE API at `/api` so a browser
frontend can talk to the orchestrator without implementing the A2A JSON-RPC
protocol. The API is mounted on the same Express server as the agent cards
(`agents/src/a2a-server.ts`), so starting the normal dev server is enough:

```sh
cd agents
npm run dev
```

Default base URL: `http://localhost:4000/api`.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Health check |
| `GET` | `/agents` | List specialist agents the orchestrator can delegate to |
| `POST` | `/chat` | Ask the orchestrator and wait for the final answer |
| `POST` | `/chat/stream` | Ask the orchestrator and stream progress + tokens as SSE |

### `POST /chat`

Request:

```json
{
  "message": "Research the state of solid-state batteries and write a report",
  "history": [
    { "role": "user", "content": "Hi" },
    { "role": "assistant", "content": "How can I help?" }
  ],
  "contextId": "optional-client-side-conversation-id"
}
```

- `message` (required) — the new user turn.
- `history` (optional) — prior turns, oldest first. Do **not** include the new
  `message`. Send it back on each request to keep the conversation coherent.
- `contextId` (optional) — echoed in the response. If omitted, the server
  generates one.

Response:

```json
{
  "contextId": "3f9e...",
  "answer": "Final Markdown/text answer",
  "steps": [
    { "node": "model_request", "message": "Calling ask_researcher_agent" },
    { "node": "tools", "message": "Step: tools" }
  ]
}
```

Errors use a non-2xx status and `{ "error": "...", "issues": [...] }`. A
downstream agent failure returns `502`.

### `POST /chat/stream`

Same request body as `POST /chat`. Response is
`text/event-stream`, where every `data:` line is a JSON object:

```
data: {"type":"meta","contextId":"3f9e..."}

data: {"type":"step","node":"model_request","message":"Calling ask_researcher_agent","at":"2026-01-01T00:00:00.000Z"}

data: {"type":"token","text":"Solid-state batteries "}

data: {"type":"done","contextId":"3f9e...","answer":"...","steps":[...]}
```

Event types:

- `meta` — sent immediately; contains `contextId`.
- `step` — orchestrator progress, including which specialist agent it calls.
- `token` — a chunk of the orchestrator's own output. Concatenate tokens to
  build the answer as it arrives.
- `done` — final answer plus the collected steps. Prefer this over the
  concatenated tokens when it arrives.
- `error` — `{ "message": "..." }`; the stream then closes.

Lines starting with `:` are keep-alive comments; ignore them.

Browser example:

```js
const res = await fetch("http://localhost:4000/api/chat/stream", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    message: "Translate 'good morning' to Japanese",
    history,
  }),
});

const reader = res.body.getReader();
const decoder = new TextDecoder();
let buffer = "";

for (;;) {
  const { value, done } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });

  const events = buffer.split("\n\n");
  buffer = events.pop() ?? "";

  for (const raw of events) {
    const data = raw
      .split("\n")
      .find((line) => line.startsWith("data:"))
      ?.slice(5)
      .trim();
    if (!data) continue;

    const event = JSON.parse(data);
    if (event.type === "token") appendToAnswer(event.text);
    if (event.type === "done") finish(event.answer);
    if (event.type === "error") showError(event.message);
  }
}
```

### `GET /agents`

```json
{
  "agents": [
    {
      "id": "researcher_agent",
      "name": "Researcher Agent",
      "description": "Searches the web ...",
      "skills": ["Web research: Finds and summarizes sources"],
      "url": "http://localhost:4000/a2a/researcher"
    }
  ]
}
```

Discovery results are cached for 30 seconds. The orchestrator itself is
excluded.

## CORS

By default the API allows any origin (`Access-Control-Allow-Origin: *`). To
restrict it, set a comma-separated allowlist in `agents/.env`:

```sh
CORS_ORIGIN=http://localhost:5173,https://app.example.com
```

## Limitations

- Conversation state is client-managed via `history`; there is no server-side
  session store.
- `token` events come from the orchestrator model. Work performed by specialist
  agents over A2A is observable through `step` events, not token streaming.
- The API is unauthenticated. Put it behind your auth layer or keep it on a
  private network before exposing it publicly.
