# Orchestra frontend

A Next.js workspace for the A2A orchestrator. It provides a streaming chat UI,
a live specialist roster, Markdown reports, conversation persistence, and
light/dark themes.

## Run it

Start the agent server first (from the repo root):

```bash
cd agents
npm run dev
# A2A + frontend API on http://localhost:4000
```

Then start this app:

```bash
cd frontend
npm install
npm run dev
# UI on http://localhost:3000
```

The UI talks to the API added in `agents/src/api.ts`. By default it uses
`http://localhost:4000`. To point at another deployment, create `.env.local`:

```bash
NEXT_PUBLIC_ORCHESTRATOR_URL=https://your-orchestrator.example.com
```

If the UI is served from another origin, allow that origin in `agents/.env`:

```bash
CORS_ORIGIN=http://localhost:3000
```

## Features

- Streaming answers over SSE (`/api/chat/stream`) with token and activity events
- Agent roster from `/api/agents`, including refresh and connection health
- Markdown rendering with GFM tables and syntax-friendly code blocks
- Conversation history sent back as context, persisted locally in the browser
- Stop generation, copy answer, jump-to-latest, and responsive mobile sidebar
- Dark and light themes, following the system preference on first visit

## Scripts

```bash
npm run dev    # development server
npm run build  # production build
npm run start  # serve the production build
npm run lint   # eslint
```

## Structure

```
app/
  layout.tsx              fonts, metadata, theme bootstrap
  page.tsx                renders the workspace
  globals.css             design tokens, layout, chat and Markdown styles
components/
  chat-app.tsx            state, streaming, persistence, health polling
  chat-sidebar.tsx        brand, new chat, specialist roster, connection
  chat-composer.tsx       auto-growing composer and stop control
  message-item.tsx        user/assistant messages, activity trace, copy
  markdown-content.tsx    react-markdown + remark-gfm
  empty-state.tsx         hero and starter prompts
lib/
  api.ts                  typed API client and SSE parser
  types.ts                shared UI types
```
