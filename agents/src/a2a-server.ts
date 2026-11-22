import "dotenv/config";
import express from "express";
import { v4 as uuid } from "uuid";
import type { AgentCard, AgentSkill, Task } from "@a2a-js/sdk";
import {
  AgentExecutor,
  RequestContext,
  ExecutionEventBus,
  DefaultRequestHandler,
  InMemoryTaskStore,
} from "@a2a-js/sdk/server";
import {
  agentCardHandler,
  jsonRpcHandler,
  UserBuilder,
} from "@a2a-js/sdk/server/express";

import { graph as researcher } from "./researcher.js";
import { graph as writer } from "./writer.js";
import { graph as translator } from "./translator.js";
import { graph as orchestrator } from "./orchestrator.js";
import { registerApi } from "./api.js";

const PORT = Number(process.env.PORT ?? 4000);
const PUBLIC_URL = process.env.PUBLIC_URL ?? `http://localhost:${PORT}`;

const textOf = (c: any): string =>
  typeof c === "string"
    ? c
    : Array.isArray(c)
      ? c.map((b) => (typeof b === "string" ? b : (b?.text ?? ""))).join("")
      : "";

/** Turns a graph "updates" chunk into a readable progress message. */
function describeStep(node: string, update: any): string {
  const msgs = Array.isArray(update?.messages) ? update.messages : [];
  const last = msgs.at(-1);
  const calls: any[] = last?.tool_calls ?? [];
  if (calls.length > 0) {
    return `Calling ${calls.map((c) => c.name).join(", ")}`;
  }
  return `Step: ${node}`;
}

/** Wraps a compiled LangGraph (with a `messages` state) as an A2A executor. */
class GraphExecutor implements AgentExecutor {
  constructor(private graph: any) {}

  async execute(ctx: RequestContext, bus: ExecutionEventBus) {
    const { taskId, contextId, userMessage, task } = ctx;
    const now = () => new Date().toISOString();
    const say = (text: string) =>
      bus.publish({
        kind: "status-update",
        taskId,
        contextId,
        final: false,
        status: {
          state: "working",
          timestamp: now(),
          message: {
            kind: "message",
            messageId: uuid(),
            role: "agent",
            parts: [{ kind: "text", text }],
          },
        },
      });

    if (!task) {
      bus.publish({
        kind: "task",
        id: taskId,
        contextId,
        status: { state: "submitted", timestamp: now() },
        history: [userMessage],
      } as Task);
    }

    const input = userMessage.parts
      .map((p: any) => (p.kind === "text" ? p.text : ""))
      .join("\n");

    try {
      let finalState: any;
      const stream = await this.graph.stream(
        { messages: [{ role: "user", content: input }] },
        { streamMode: ["updates", "values"], recursionLimit: 25 },
      );
      for await (const [mode, chunk] of stream) {
        if (mode === "updates") {
          for (const [node, update] of Object.entries(chunk)) {
            say(describeStep(node, update));
          }
        } else {
          finalState = chunk;
        }
      }

      const answer = textOf(finalState?.messages?.at(-1)?.content);
      if (!answer) throw new Error("Graph returned no message");

      bus.publish({
        kind: "artifact-update",
        taskId,
        contextId,
        artifact: {
          artifactId: uuid(),
          name: "result",
          parts: [{ kind: "text", text: answer }],
        },
      });
      bus.publish({
        kind: "status-update",
        taskId,
        contextId,
        final: true,
        status: { state: "completed", timestamp: now() },
      });
    } catch (e: any) {
      bus.publish({
        kind: "status-update",
        taskId,
        contextId,
        final: true,
        status: {
          state: "failed",
          timestamp: now(),
          message: {
            kind: "message",
            messageId: uuid(),
            role: "agent",
            parts: [{ kind: "text", text: e.message }],
          },
        },
      });
    }
    bus.finished();
  }

  cancelTask = async () => {};
}

const defs: {
  id: string;
  name: string;
  description: string;
  skills: AgentSkill[];
  graph: any;
}[] = [
  {
    id: "researcher",
    name: "Researcher Agent",
    description:
      "Searches the web and returns sourced research findings on a topic.",
    skills: [
      {
        id: "research",
        name: "Web research",
        description: "Finds and summarizes sources",
        tags: ["research"],
      },
    ],
    graph: researcher,
  },
  {
    id: "writer",
    name: "Writer Agent",
    description:
      "Turns research notes into a polished Markdown report with sources.",
    skills: [
      {
        id: "write",
        name: "Report writing",
        description: "Drafts and edits reports from notes",
        tags: ["writing"],
      },
    ],
    graph: writer,
  },
  {
    id: "translator",
    name: "Translator Agent",
    description: "Translates text between languages.",
    skills: [
      {
        id: "translate",
        name: "Translation",
        description: "Translates any text into a requested language",
        tags: ["translation"],
      },
    ],
    graph: translator,
  },
  {
    id: "orchestrator",
    name: "Research Orchestrator",
    description:
      "Discovers specialist agents from their Agent Cards and delegates tasks to the right ones.",
    skills: [
      {
        id: "delegate",
        name: "Task delegation",
        description:
          "Chooses and coordinates agents for research, writing and translation requests",
        tags: ["orchestration"],
      },
    ],
    graph: orchestrator,
  },
];

const app = express();

// Frontend-facing REST + SSE API (mounted at /api)
registerApi(app);

for (const d of defs) {
  const card: AgentCard = {
    name: d.name,
    description: d.description,
    url: `${PUBLIC_URL}/a2a/${d.id}`,
    version: "1.0.0",
    protocolVersion: "0.3.0",
    capabilities: { streaming: true },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain"],
    skills: d.skills,
  };
  const handler = new DefaultRequestHandler(
    card,
    new InMemoryTaskStore(),
    new GraphExecutor(d.graph),
  );

  // Card route first, so the JSON-RPC route on the same prefix doesn't swallow it
  app.use(
    `/a2a/${d.id}/.well-known/agent-card.json`,
    agentCardHandler({ agentCardProvider: handler }),
  );
  app.use(
    `/a2a/${d.id}`,
    jsonRpcHandler({
      requestHandler: handler,
      userBuilder: UserBuilder.noAuthentication,
    }),
  );
}

app.listen(PORT, () => {
  console.log(`A2A server on ${PUBLIC_URL}`);
  console.log(`Frontend API: ${PUBLIC_URL}/api`);
  for (const d of defs) console.log(`  ${d.name}: ${PUBLIC_URL}/a2a/${d.id}`);
});
