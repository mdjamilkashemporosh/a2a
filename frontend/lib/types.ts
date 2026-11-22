export type ChatRole = "user" | "assistant";

export interface AgentStep {
  node: string;
  message: string;
  at?: string;
}

export interface Agent {
  id: string;
  name: string;
  description: string;
  skills: string[];
  url: string;
}

export interface ChatTurn {
  role: "system" | "user" | "assistant";
  content: string;
}

export type MessageStatus = "streaming" | "done" | "stopped" | "error";

export interface UiMessage {
  id: string;
  role: ChatRole;
  content: string;
  steps: AgentStep[];
  status: MessageStatus;
  error?: string;
  createdAt: number;
}
