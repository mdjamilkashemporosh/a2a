"use client";

import { Moon, Plus, RefreshCw, Sun, X } from "lucide-react";

import { API_HOST } from "@/lib/api";
import type { Agent } from "@/lib/types";
import { BrandMark } from "./brand-mark";

interface ChatSidebarProps {
  agents: Agent[];
  loading: boolean;
  error: string | null;
  online: boolean | null;
  theme: "dark" | "light";
  open: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onRefreshAgents: () => void;
  onToggleTheme: () => void;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}

export function ChatSidebar({
  agents,
  loading,
  error,
  online,
  theme,
  open,
  onClose,
  onNewChat,
  onRefreshAgents,
  onToggleTheme,
}: ChatSidebarProps) {
  const connectionClass =
    online === true ? "online" : online === false ? "offline" : "checking";

  const connectionLabel =
    online === true ? "Connected" : online === false ? "Offline" : "Connecting";

  return (
    <aside className={`sidebar${open ? " is-open" : ""}`}>
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <BrandMark size={16} />
        </span>
        <span className="brand-copy">
          <span className="brand-name">Orchestra</span>
          <span className="brand-sub">Workspace</span>
        </span>
        <button
          type="button"
          className="icon-button sidebar-close"
          onClick={onClose}
          aria-label="Close sidebar"
        >
          <X size={17} />
        </button>
      </div>

      <button type="button" className="new-chat" onClick={onNewChat}>
        <Plus size={16} />
        New conversation
      </button>

      <section className="sidebar-section" aria-labelledby="specialists-title">
        <div className="section-head">
          <span id="specialists-title">Agents</span>
          <span className="section-count">{agents.length}</span>
          <button
            type="button"
            className="icon-button tiny"
            onClick={onRefreshAgents}
            disabled={loading}
            aria-label="Refresh specialists"
            title="Refresh specialists"
          >
            <RefreshCw size={13} className={loading ? "spin" : undefined} />
          </button>
        </div>

        <div className="agent-list">
          {loading && agents.length === 0 && (
            <>
              <div className="agent-skeleton" />
              <div className="agent-skeleton" />
              <div className="agent-skeleton" />
            </>
          )}

          {!loading && agents.length === 0 && (
            <p className="agents-empty">
              {error
                ? "Could not load the specialist roster."
                : "No specialists discovered yet."}
            </p>
          )}

          {agents.map((agent) => (
            <div className="agent" key={agent.id} title={agent.url}>
              <span className="agent-avatar" aria-hidden="true">
                {initials(agent.name)}
              </span>
              <span className="agent-info">
                <span className="agent-name">{agent.name}</span>
                <span className="agent-desc" title={agent.description}>
                  {agent.description}
                </span>
              </span>
            </div>
          ))}
        </div>
      </section>

      <footer className="sidebar-footer">
        <div className={`connection ${connectionClass}`}>
          <span className="connection-dot" aria-hidden="true" />
          <span className="connection-copy">
            <span className="connection-label">{connectionLabel}</span>
            <span className="connection-host">{API_HOST}</span>
          </span>
        </div>

        <button
          type="button"
          className="icon-button theme-button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </footer>
    </aside>
  );
}
