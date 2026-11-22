"use client";

import { ArrowRight } from "lucide-react";

const SUGGESTIONS = [
  {
    title: "Research and write a report",
    description: "Investigate a topic and produce a sourced brief.",
    prompt:
      "Research the current state of solid-state EV batteries and write a concise report with sources.",
  },
  {
    title: "Translate text",
    description: "Translate while preserving meaning and tone.",
    prompt:
      "Translate 'Good morning — thanks for joining the call' into Japanese, Korean, and Arabic.",
  },
  {
    title: "Compare options",
    description: "Evaluate trade-offs and get a recommendation.",
    prompt:
      "Compare three open-source vector databases for a small engineering team and recommend one.",
  },
  {
    title: "Explain a concept",
    description: "Get a concise, well-sourced explanation.",
    prompt:
      "Explain how A2A agents discover each other and delegate work, with a simple example.",
  },
];

interface EmptyStateProps {
  onSelect: (prompt: string) => void;
}

export function EmptyState({ onSelect }: EmptyStateProps) {
  return (
    <section className="empty">
      <h1>What should we work on?</h1>
      <p>
        Give the orchestrator a task. It plans the work and calls on specialist
        agents when needed.
      </p>

      <div className="empty-label">Suggested prompts</div>

      <div className="suggestions">
        {SUGGESTIONS.map((suggestion, index) => (
          <button
            key={suggestion.title}
            type="button"
            className="suggestion"
            onClick={() => onSelect(suggestion.prompt)}
          >
            <span className="suggestion-index" aria-hidden="true">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="suggestion-copy">
              <span className="suggestion-title">{suggestion.title}</span>
              <span className="suggestion-desc">{suggestion.description}</span>
            </span>
            <ArrowRight
              className="suggestion-arrow"
              size={14}
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
    </section>
  );
}
