import "dotenv/config";
import { ChatDeepSeek } from "@langchain/deepseek";

export const llm = new ChatDeepSeek({
  model: "deepseek-chat",
  temperature: 0.3,
});

export const textOf = (c: unknown): string =>
  typeof c === "string" ? c : JSON.stringify(c);
