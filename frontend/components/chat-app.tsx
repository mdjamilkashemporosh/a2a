"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, LoaderCircle, Menu, Plus, WifiOff } from "lucide-react";

import { API_HOST, getAgents, getHealth, streamChat } from "@/lib/api";
import type { Agent, AgentStep, ChatTurn, UiMessage } from "@/lib/types";
import { ChatComposer } from "./chat-composer";
import { ChatSidebar } from "./chat-sidebar";
import { EmptyState } from "./empty-state";
import { MessageItem } from "./message-item";

const CONVERSATION_KEY = "orchestra.conversation.v1";
const THEME_KEY = "orchestra.theme";
const HEALTH_INTERVAL_MS = 20_000;

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function errorText(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Something went wrong while contacting the orchestrator.";
}

function truncate(value: string, limit = 54): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > limit ? `${clean.slice(0, limit).trimEnd()}…` : clean;
}

function normalizeStep(value: unknown): AgentStep | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.node !== "string" ||
    typeof candidate.message !== "string"
  ) {
    return null;
  }

  return {
    node: candidate.node,
    message: candidate.message,
    at: typeof candidate.at === "string" ? candidate.at : undefined,
  };
}

function normalizeMessage(value: unknown): UiMessage | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;

  if (candidate.role !== "user" && candidate.role !== "assistant") return null;
  if (typeof candidate.content !== "string") return null;

  const error =
    typeof candidate.error === "string" ? candidate.error : undefined;

  if (candidate.role === "assistant" && !candidate.content.trim() && !error) {
    return null;
  }

  const status =
    candidate.status === "error" || candidate.status === "stopped"
      ? candidate.status
      : "done";

  const steps = Array.isArray(candidate.steps)
    ? candidate.steps
        .map(normalizeStep)
        .filter((step): step is AgentStep => step !== null)
    : [];

  return {
    id: typeof candidate.id === "string" ? candidate.id : createId(),
    role: candidate.role,
    content: candidate.content,
    steps,
    status,
    error,
    createdAt:
      typeof candidate.createdAt === "number"
        ? candidate.createdAt
        : Date.now(),
  };
}

export function ChatApp() {
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsError, setAgentsError] = useState<string | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [showJump, setShowJump] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const contextIdRef = useRef("");
  const stickToBottomRef = useRef(true);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(CONVERSATION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          messages?: unknown;
          contextId?: unknown;
        };

        if (Array.isArray(parsed.messages)) {
          setMessages(
            parsed.messages
              .map(normalizeMessage)
              .filter((message): message is UiMessage => message !== null),
          );
        }

        if (typeof parsed.contextId === "string" && parsed.contextId) {
          contextIdRef.current = parsed.contextId;
        }
      }
    } catch {
      // A corrupt or unavailable store should not block the workspace.
    }

    const storedTheme = window.localStorage.getItem(THEME_KEY);
    const nextTheme: "dark" | "light" =
      storedTheme === "light" || storedTheme === "dark"
        ? storedTheme
        : window.matchMedia("(prefers-color-scheme: light)").matches
          ? "light"
          : "dark";

    setTheme(nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || streaming) return;

    try {
      window.localStorage.setItem(
        CONVERSATION_KEY,
        JSON.stringify({
          contextId: contextIdRef.current,
          messages: messages.map(
            ({ id, role, content, steps, status, error, createdAt }) => ({
              id,
              role,
              content,
              steps,
              status,
              error,
              createdAt,
            }),
          ),
        }),
      );
    } catch {
      // Persistence is best-effort (private mode, quota, etc.).
    }
  }, [messages, hydrated, streaming]);

  const checkHealth = useCallback(async () => {
    try {
      await getHealth();
      setOnline(true);
    } catch {
      setOnline(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
    const timer = window.setInterval(() => {
      void checkHealth();
    }, HEALTH_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [checkHealth]);

  const loadAgents = useCallback(async () => {
    setAgentsLoading(true);
    setAgentsError(null);

    try {
      setAgents(await getAgents());
    } catch (error) {
      setAgentsError(errorText(error));
    } finally {
      setAgentsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAgents();
  }, [loadAgents]);

  useEffect(() => {
    if (!stickToBottomRef.current) return;
    bottomRef.current?.scrollIntoView({
      behavior: streaming ? "auto" : "smooth",
      block: "end",
    });
  }, [messages, streaming]);

  const handleScroll = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;

    const distance =
      element.scrollHeight - element.scrollTop - element.clientHeight;

    stickToBottomRef.current = distance < 96;
    setShowJump(distance > 280);
  }, []);

  const jumpToBottom = useCallback(() => {
    stickToBottomRef.current = true;
    setShowJump(false);
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || streaming || abortRef.current) return;

      const history: ChatTurn[] = messages
        .filter(
          (message) =>
            message.content.trim().length > 0 && message.status !== "error",
        )
        .map((message) => ({ role: message.role, content: message.content }));

      const now = Date.now();
      const assistantId = createId();

      const userMessage: UiMessage = {
        id: createId(),
        role: "user",
        content: text,
        steps: [],
        status: "done",
        createdAt: now,
      };

      const assistantMessage: UiMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        steps: [],
        status: "streaming",
        createdAt: now + 1,
      };

      setMessages((current) => [...current, userMessage, assistantMessage]);
      setInput("");
      setStreaming(true);
      stickToBottomRef.current = true;
      setShowJump(false);

      if (!contextIdRef.current) contextIdRef.current = createId();

      const controller = new AbortController();
      abortRef.current = controller;

      const patchAssistant = (patch: (message: UiMessage) => UiMessage) => {
        setMessages((current) =>
          current.map((message) =>
            message.id === assistantId ? patch(message) : message,
          ),
        );
      };

      try {
        await streamChat({
          message: text,
          history,
          contextId: contextIdRef.current,
          signal: controller.signal,
          onEvent: (event) => {
            if (event.type === "token") {
              patchAssistant((message) => ({
                ...message,
                content: message.content + event.text,
              }));
              return;
            }

            if (event.type === "step") {
              patchAssistant((message) => {
                const previous = message.steps.at(-1);
                if (
                  previous &&
                  previous.node === event.node &&
                  previous.message === event.message
                ) {
                  return message;
                }

                return {
                  ...message,
                  steps: [
                    ...message.steps,
                    { node: event.node, message: event.message, at: event.at },
                  ],
                };
              });
              return;
            }

            if (event.type === "done") {
              patchAssistant((message) => ({
                ...message,
                content: event.answer || message.content,
                steps: event.steps?.length ? event.steps : message.steps,
                status: "done",
              }));
              return;
            }

            if (event.type === "error") {
              patchAssistant((message) => ({
                ...message,
                status: "error",
                error: event.message,
              }));
            }
          },
        });

        patchAssistant((message) => {
          if (message.status !== "streaming") return message;
          if (message.content.trim()) return { ...message, status: "done" };
          return {
            ...message,
            status: "error",
            error: "The orchestra returned an empty answer.",
          };
        });
      } catch (error) {
        if (controller.signal.aborted) {
          patchAssistant((message) => ({ ...message, status: "stopped" }));
        } else {
          patchAssistant((message) => ({
            ...message,
            status: "error",
            error: errorText(error),
          }));
          setOnline(false);
        }
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        setStreaming(false);
      }
    },
    [messages, streaming],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const newChat = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setMessages([]);
    setInput("");
    contextIdRef.current = createId();
    stickToBottomRef.current = true;
    setShowJump(false);
    setSidebarOpen(false);

    try {
      window.localStorage.removeItem(CONVERSATION_KEY);
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;

    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore storage failures.
    }
  }, [theme]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setSidebarOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const retryConnection = useCallback(() => {
    void checkHealth();
    void loadAgents();
  }, [checkHealth, loadAgents]);

  const title = useMemo(() => {
    const firstUser = messages.find((message) => message.role === "user");
    return firstUser ? truncate(firstUser.content) : "New conversation";
  }, [messages]);

  const connectionClass =
    online === true ? "online" : online === false ? "offline" : "checking";
  const connectionLabel =
    online === true ? "Connected" : online === false ? "Offline" : "Connecting";

  return (
    <div className="app-shell">
      <button
        type="button"
        className={`sidebar-scrim${sidebarOpen ? " is-open" : ""}`}
        onClick={() => setSidebarOpen(false)}
        aria-label="Close sidebar"
        aria-hidden={!sidebarOpen}
        tabIndex={sidebarOpen ? 0 : -1}
      />

      <ChatSidebar
        agents={agents}
        loading={agentsLoading}
        error={agentsError}
        online={online}
        theme={theme}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onNewChat={newChat}
        onRefreshAgents={() => void loadAgents()}
        onToggleTheme={toggleTheme}
      />

      <main className="main">
        <header className="topbar">
          <button
            type="button"
            className="icon-button menu-button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open sidebar"
          >
            <Menu size={18} />
          </button>

          <div className="topbar-heading">
            <span className="topbar-title">{title}</span>
            <span className="topbar-sub">
              {agents.length > 0
                ? `${agents.length} agents`
                : "Agent workspace"}
            </span>
          </div>

          <div className="topbar-actions">
            <span
              className={`connection-inline ${connectionClass}`}
              title={`Orchestrator API at ${API_HOST}`}
            >
              <span className="connection-dot" aria-hidden="true" />
              {connectionLabel}
            </span>

            <span className="topbar-divider" aria-hidden="true" />

            <button
              type="button"
              className="icon-button"
              onClick={newChat}
              aria-label="New conversation"
              title="New conversation"
            >
              <Plus size={16} />
            </button>
          </div>
        </header>

        <div className="chat-scroll" ref={scrollRef} onScroll={handleScroll}>
          <div className="chat-inner">
            {!hydrated ? (
              <div className="boot" role="status">
                <LoaderCircle className="spin" size={17} />
                Loading workspace…
              </div>
            ) : (
              <>
                {online === false && (
                  <div className="offline-banner" role="status">
                    <WifiOff size={16} />
                    <span>
                      Can&apos;t reach the orchestrator at{" "}
                      <strong>{API_HOST}</strong>.
                    </span>
                    <button
                      type="button"
                      className="ghost-button"
                      onClick={retryConnection}
                    >
                      Retry
                    </button>
                  </div>
                )}

                {messages.length === 0 ? (
                  <EmptyState onSelect={(prompt) => void send(prompt)} />
                ) : (
                  <div className="messages">
                    {messages.map((message) => (
                      <MessageItem key={message.id} message={message} />
                    ))}
                  </div>
                )}
              </>
            )}

            <div ref={bottomRef} className="scroll-anchor" aria-hidden="true" />
          </div>
        </div>

        {showJump && (
          <button
            type="button"
            className="jump-button"
            onClick={jumpToBottom}
            aria-label="Scroll to latest message"
            title="Scroll to latest"
          >
            <ArrowDown size={17} />
          </button>
        )}

        <div className="composer-dock">
          <ChatComposer
            value={input}
            streaming={streaming}
            specialistCount={agents.length}
            onChange={setInput}
            onSend={(text) => void send(text)}
            onStop={stop}
          />
        </div>
      </main>
    </div>
  );
}
