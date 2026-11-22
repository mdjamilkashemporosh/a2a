import { createAgent } from "langchain";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { llm } from "./llm.js";

const webSearch = tool(
  async ({ query }) => {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.TAVILY_API_KEY}`,
      },
      body: JSON.stringify({ query, max_results: 5 }),
    });
    if (!res.ok) throw new Error(`Tavily error ${res.status}`);
    const data: any = await res.json();
    return JSON.stringify(
      data.results.map((r: any) => ({
        title: r.title,
        url: r.url,
        content: r.content,
      })),
    );
  },
  {
    name: "web_search",
    description: "Search the web for current information on a query.",
    schema: z.object({ query: z.string().describe("The search query") }),
  },
);

export const graph = createAgent({
  model: llm,
  tools: [webSearch],
  systemPrompt:
    "You are a meticulous web researcher. Run 2-4 targeted searches, then return " +
    "structured findings: key facts, figures and differing viewpoints, each with " +
    "its source URL. Do not write a polished article; just report findings.",
});
