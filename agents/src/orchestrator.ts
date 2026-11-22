import { createAgent } from "langchain";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { llm } from "./llm.js";
import { callAgent } from "./a2a.js";
import { discoverAgents } from "./discovery.js";

const SELF = `${process.env.PUBLIC_URL ?? "http://localhost:4000"}/a2a/orchestrator`;

async function buildAgent() {
  const agents = (await discoverAgents()).filter((a) => a.url !== SELF); // never call yourself
  if (agents.length === 0)
    throw new Error("No agents discovered. Check AGENT_URLS in .env");

  const tools = agents.map((a) =>
    tool(
      async ({ task }) => {
        console.log(`→ delegating to ${a.name}`);
        return await callAgent(a.url, task);
      },
      {
        name: `ask_${a.id}`,
        description: `${a.description} Skills: ${a.skills.join("; ")}`,
        schema: z.object({
          task: z
            .string()
            .describe(
              "A self-contained instruction. Include all context the agent needs.",
            ),
        }),
      },
    ),
  );

  const roster = agents
    .map((a) => `- ask_${a.id}: ${a.description}`)
    .join("\n");

  return createAgent({
    model: llm,
    tools,
    systemPrompt:
      "You are an orchestrator. Specialist agents are available as tools:\n" +
      roster +
      "\n\n" +
      "Choose which agents to call, and in what order, based on the user's request. " +
      "Skip agents you don't need. Answer simple questions directly. " +
      "When one agent's output is needed by another, pass the FULL text in the task. " +
      "If an agent returns a finished report, return it to the user verbatim.",
  });
}

// Discovery happens on each run, so new agents are picked up without a restart.
export const graph = {
  async stream(input: any, options: any) {
    const agent = await buildAgent();
    return agent.stream(input, options);
  },
};
