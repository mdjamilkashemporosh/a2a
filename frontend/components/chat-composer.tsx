"use client";

import { useEffect, useRef } from "react";
import { ArrowUp, Square } from "lucide-react";

interface ChatComposerProps {
  value: string;
  streaming: boolean;
  specialistCount: number;
  onChange: (value: string) => void;
  onSend: (value: string) => void;
  onStop: () => void;
}

export function ChatComposer({
  value,
  streaming,
  specialistCount,
  onChange,
  onSend,
  onStop,
}: ChatComposerProps) {
  const textarea = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = textarea.current;
    if (!element) return;

    element.style.height = "0px";
    element.style.height = `${Math.min(element.scrollHeight, 200)}px`;
  }, [value]);

  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) {
      textarea.current?.focus();
    }
  }, []);

  function submit() {
    if (streaming) return;
    const trimmed = value.trim();
    if (!trimmed) return;
    onSend(trimmed);
  }

  return (
    <div className="composer-wrap">
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <textarea
          ref={textarea}
          value={value}
          rows={1}
          maxLength={20_000}
          placeholder="Message Orchestra…"
          aria-label="Message the orchestra"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && streaming) {
              event.preventDefault();
              onStop();
              return;
            }

            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              submit();
            }
          }}
        />

        {streaming ? (
          <button
            type="button"
            className="send-button stop-button"
            onClick={onStop}
            aria-label="Stop generating"
            title="Stop generating (Esc)"
          >
            <Square size={11} fill="currentColor" />
          </button>
        ) : (
          <button
            type="submit"
            className="send-button"
            disabled={!value.trim()}
            aria-label="Send message"
            title="Send message (Enter)"
          >
            <ArrowUp size={16} />
          </button>
        )}
      </form>

      <div className="composer-hint">
        <span>
          <kbd>Enter</kbd> to send · <kbd>Shift</kbd> + <kbd>Enter</kbd> for a
          new line
        </span>
        {specialistCount > 0 && (
          <span>
            {specialistCount} {specialistCount === 1 ? "agent" : "agents"}
          </span>
        )}
      </div>
    </div>
  );
}
