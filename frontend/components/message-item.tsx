"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, CircleAlert, Copy } from "lucide-react";

import type { AgentStep, UiMessage } from "@/lib/types";
import { BrandMark } from "./brand-mark";
import { MarkdownContent } from "./markdown-content";

function formatTime(value: number): string {
  return new Date(value).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function humanizeStep(step: AgentStep): string {
  if (step.message.startsWith("Calling ")) return step.message;
  if (step.node === "model_request") return "Planning the work";
  if (step.node === "tools") return "Delegating to a specialist";
  return `Working on ${step.node.replace(/_/g, " ")}`;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timeout.current) clearTimeout(timeout.current);
    },
    [],
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timeout.current) clearTimeout(timeout.current);
      timeout.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard access can be denied; leave the button in its default state.
    }
  }

  return (
    <button
      type="button"
      className="ghost-button"
      onClick={copy}
      aria-label={copied ? "Copied answer" : "Copy answer"}
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function TypingIndicator({ step }: { step?: AgentStep }) {
  return (
    <div className="typing" role="status" aria-live="polite">
      <span className="typing-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <span>{step ? humanizeStep(step) : "Thinking"}</span>
    </div>
  );
}

export function MessageItem({ message }: { message: UiMessage }) {
  if (message.role === "user") {
    return (
      <article className="message user">
        <div className="message-body">
          <div className="user-bubble">{message.content}</div>
        </div>
      </article>
    );
  }

  const isStreaming = message.status === "streaming";
  const latestStep = message.steps.at(-1);

  return (
    <article className="message assistant">
      <div className="message-avatar assistant-avatar" aria-hidden="true">
        <BrandMark size={14} />
      </div>

      <div className="message-body">
        <div className="message-meta">
          <span className="message-author">Orchestra</span>
          <span className="message-dot" aria-hidden="true" />
          <time dateTime={new Date(message.createdAt).toISOString()}>
            {formatTime(message.createdAt)}
          </time>
          {isStreaming && (
            <span className="generating">
              <span className="generating-dot" aria-hidden="true" />
              Generating
            </span>
          )}
        </div>

        {message.steps.length > 0 && isStreaming && message.content && (
          <div className="activity-live" role="status">
            <span className="activity-spinner" aria-hidden="true" />
            <span>{latestStep ? humanizeStep(latestStep) : "Working"}</span>
          </div>
        )}

        {message.steps.length > 0 && !isStreaming && (
          <details className="activity">
            <summary>
              <ChevronRight className="activity-chevron" size={12} />
              Activity · {message.steps.length}{" "}
              {message.steps.length === 1 ? "step" : "steps"}
            </summary>
            <ol className="activity-list">
              {message.steps.map((step, index) => (
                <li key={`${step.node}-${index}`}>{humanizeStep(step)}</li>
              ))}
            </ol>
          </details>
        )}

        {message.content ? (
          <MarkdownContent content={message.content} streaming={isStreaming} />
        ) : isStreaming ? (
          <TypingIndicator step={latestStep} />
        ) : null}

        {message.error && (
          <div className="message-error" role="alert">
            <CircleAlert size={14} />
            <span>{message.error}</span>
          </div>
        )}

        {message.status === "stopped" && (
          <p className="message-stopped">Generation stopped.</p>
        )}

        {message.content && !isStreaming && (
          <div className="message-actions">
            <CopyButton text={message.content} />
          </div>
        )}
      </div>
    </article>
  );
}
