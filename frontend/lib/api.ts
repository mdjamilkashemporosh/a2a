import type { Agent, AgentStep, ChatTurn } from "./types";

const DEFAULT_BASE_URL = "http://localhost:4000";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_ORCHESTRATOR_URL ?? DEFAULT_BASE_URL
).replace(/\/+$/, "");

export const API_HOST = API_BASE_URL.replace(/^https?:\/\//, "");

export interface HealthResponse {
  status: string;
  service?: string;
  uptimeSeconds?: number;
}

export type ChatStreamEvent =
  | { type: "meta"; contextId: string }
  | { type: "token"; text: string }
  | { type: "step"; node: string; message: string; at?: string }
  | { type: "done"; contextId: string; answer: string; steps: AgentStep[] }
  | { type: "error"; contextId?: string; message: string };

export interface StreamChatOptions {
  message: string;
  history: ChatTurn[];
  contextId: string;
  signal?: AbortSignal;
  onEvent: (event: ChatStreamEvent) => void;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      error?: unknown;
      issues?: unknown;
    };

    if (typeof body.error === "string") {
      if (Array.isArray(body.issues) && body.issues.length > 0) {
        const details = body.issues
          .map((issue) =>
            issue && typeof issue === "object" && "message" in issue
              ? String((issue as { message?: unknown }).message ?? "")
              : "",
          )
          .filter(Boolean)
          .join("; ");

        if (details) return `${body.error}: ${details}`;
      }
      return body.error;
    }
  } catch {
    // The server did not return JSON; fall through to a status message.
  }

  return `The orchestrator returned ${response.status} ${response.statusText}`.trim();
}

function isAgent(value: unknown): value is Agent {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;

  return (
    typeof candidate.id === "string" &&
    typeof candidate.name === "string" &&
    typeof candidate.description === "string" &&
    Array.isArray(candidate.skills) &&
    candidate.skills.every((skill) => typeof skill === "string") &&
    typeof candidate.url === "string"
  );
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE_URL}/api/health`, {
    signal,
    cache: "no-store",
  });

  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()) as HealthResponse;
}

export async function getAgents(signal?: AbortSignal): Promise<Agent[]> {
  const response = await fetch(`${API_BASE_URL}/api/agents`, {
    signal,
    cache: "no-store",
  });

  if (!response.ok) throw new Error(await readError(response));

  const body = (await response.json()) as { agents?: unknown };
  if (!Array.isArray(body.agents)) return [];
  return body.agents.filter(isAgent);
}

/**
 * Opens the orchestrator's SSE stream and dispatches each parsed event.
 * The stream ends after `done` or `error`.
 */
export async function streamChat({
  message,
  history,
  contextId,
  signal,
  onEvent,
}: StreamChatOptions): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify({ message, history, contextId }),
    signal,
    cache: "no-store",
  });

  if (!response.ok) throw new Error(await readError(response));
  if (!response.body) {
    throw new Error("This browser does not support streaming responses.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatch = (block: string) => {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).replace(/^ /, ""))
      .join("\n");

    if (!data) return;

    try {
      onEvent(JSON.parse(data) as ChatStreamEvent);
    } catch {
      // Keep consuming the stream if a single frame is malformed.
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let boundary = /\r?\n\r?\n/.exec(buffer);
      while (boundary) {
        dispatch(buffer.slice(0, boundary.index));
        buffer = buffer.slice(boundary.index + boundary[0].length);
        boundary = /\r?\n\r?\n/.exec(buffer);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) dispatch(buffer);
  } finally {
    reader.releaseLock();
  }
}
