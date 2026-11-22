import express from "express";
import { v4 as uuid } from "uuid";
import { z } from "zod";

import { graph as orchestrator } from "./orchestrator.js";
import { discoverAgents } from "./discovery.js";

const PORT = Number(process.env.PORT ?? 4000);
const SELF_URL = `${process.env.PUBLIC_URL ?? `http://localhost:${PORT}`}/a2a/orchestrator`;

const MAX_MESSAGE_CHARS = 20_000;
const MAX_HISTORY_MESSAGES = 40;
const HEARTBEAT_MS = 15_000;
const RECURSION_LIMIT = 40;

const ChatMessageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().max(MAX_MESSAGE_CHARS),
});

const ChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
  /** Prior turns, oldest first. Do not include the new `message`. */
  history: z.array(ChatMessageSchema).max(MAX_HISTORY_MESSAGES).optional(),
  /** Echoed back so the client can correlate a response with its conversation. */
  contextId: z.string().trim().max(200).optional(),
});

type ChatTurn = z.infer<typeof ChatMessageSchema>;
type ChatRequest = z.infer<typeof ChatRequestSchema>;

interface Step {
  node: string;
  message: string;
}

type ProgressEvent =
  | { type: "step"; node: string; message: string; at: string }
  | { type: "token"; text: string };

/** Extracts readable text from a LangChain message chunk's `content`. */
function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          const text = (part as { text?: unknown }).text;
          return typeof text === "string" ? text : "";
        }
        return "";
      })
      .join("");
  }
  return "";
}

/** Turns a graph "updates" chunk into a readable progress message. */
function describeStep(node: string, update: unknown): string {
  const messages = Array.isArray((update as any)?.messages)
    ? (update as any).messages
    : [];
  const last = messages.at(-1);
  const calls: any[] = last?.tool_calls ?? [];
  if (calls.length > 0) {
    return `Calling ${calls.map((c) => c.name).join(", ")}`;
  }
  return `Step: ${node}`;
}

function buildMessages(
  history: ChatTurn[] | undefined,
  message: string,
): ChatTurn[] {
  return [...(history ?? []), { role: "user", content: message }];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Runs the orchestrator and reports progress. Tokens are emitted only for the
 * orchestrator's own AI messages; specialist agents are reached over A2A, so
 * their work appears as `step` events followed by the tool result.
 */
async function runOrchestrator(
  messages: ChatTurn[],
  onEvent: (event: ProgressEvent) => void,
  signal?: AbortSignal,
): Promise<{ answer: string; steps: Step[] }> {
  const steps: Step[] = [];
  let finalState: any;

  const stream: any = await orchestrator.stream(
    { messages },
    {
      streamMode: ["messages", "updates", "values"],
      recursionLimit: RECURSION_LIMIT,
      signal,
    },
  );

  for await (const [mode, chunk] of stream) {
    if (signal?.aborted) break;

    if (mode === "messages") {
      const [message] = chunk as any[];
      const type = message?.getType?.() ?? message?.type;
      if (type !== "ai") continue;
      const text = contentToText(message?.content);
      if (text) onEvent({ type: "token", text });
    } else if (mode === "updates") {
      for (const [node, update] of Object.entries(
        chunk as Record<string, unknown>,
      )) {
        const message = describeStep(node, update);
        steps.push({ node, message });
        onEvent({ type: "step", node, message, at: new Date().toISOString() });
      }
    } else if (mode === "values") {
      finalState = chunk;
    }
  }

  if (signal?.aborted) throw new Error("Request aborted");

  const answer = contentToText(finalState?.messages?.at(-1)?.content).trim();
  if (!answer) throw new Error("Orchestrator returned no answer");
  return { answer, steps };
}

const ALLOWED_ORIGINS = (process.env.CORS_ORIGIN ?? "*")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

function applyCors(req: express.Request, res: express.Response) {
  const origin = req.headers.origin;

  if (ALLOWED_ORIGINS.includes("*")) {
    res.setHeader("Access-Control-Allow-Origin", "*");
  } else if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }

  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function badRequest(res: express.Response, error: z.ZodError) {
  res.status(400).json({
    error: "Invalid request body",
    issues: error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    })),
  });
}

function parseChatRequest(
  body: unknown,
  res: express.Response,
): ChatRequest | null {
  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    badRequest(res, parsed.error);
    return null;
  }
  return parsed.data;
}

/** Mounts the frontend-facing API under `/api`. */
export function registerApi(app: express.Express) {
  const router = express.Router();

  router.use(express.json({ limit: "1mb" }));

  router.use((req, res, next) => {
    applyCors(req, res);
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  router.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "orchestrator-api",
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  /** Specialist agents the orchestrator can currently delegate to. */
  router.get("/agents", async (_req, res) => {
    try {
      const agents = await discoverAgents();
      res.json({ agents: agents.filter((agent) => agent.url !== SELF_URL) });
    } catch (error) {
      res.status(502).json({ error: errorMessage(error) });
    }
  });

  /** Non-streaming request/response chat. */
  router.post("/chat", async (req, res) => {
    const request = parseChatRequest(req.body, res);
    if (!request) return;

    const contextId = request.contextId ?? uuid();
    try {
      const { answer, steps } = await runOrchestrator(
        buildMessages(request.history, request.message),
        () => {},
      );
      res.json({ contextId, answer, steps });
    } catch (error) {
      res.status(502).json({ contextId, error: errorMessage(error) });
    }
  });

  /**
   * Streaming chat over Server-Sent Events. Events are JSON objects with a
   * `type` of `meta`, `step`, `token`, `done` or `error`.
   */
  router.post("/chat/stream", async (req, res) => {
    const request = parseChatRequest(req.body, res);
    if (!request) return;

    const contextId = request.contextId ?? uuid();

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const send = (event: Record<string, unknown>) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) controller.abort();
    });

    send({ type: "meta", contextId });

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) res.write(": keep-alive\n\n");
    }, HEARTBEAT_MS);

    try {
      const { answer, steps } = await runOrchestrator(
        buildMessages(request.history, request.message),
        send,
        controller.signal,
      );
      send({ type: "done", contextId, answer, steps });
    } catch (error) {
      if (!controller.signal.aborted) {
        send({ type: "error", contextId, message: errorMessage(error) });
      }
    } finally {
      clearInterval(heartbeat);
      if (!res.writableEnded) res.end();
    }
  });

  app.use("/api", router);
}
