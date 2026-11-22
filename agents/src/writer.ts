import {
  StateGraph,
  MessagesAnnotation,
  START,
  END,
} from "@langchain/langgraph";
import { AIMessage } from "@langchain/core/messages";
import { llm, textOf } from "./llm.js";

const State = MessagesAnnotation; // messages only, as the A2A endpoint requires

async function draft(state: typeof State.State) {
  const notes = textOf(state.messages[0].content);
  const r = await llm.invoke([
    [
      "system",
      "You are a senior writer. Turn the research notes into a clear Markdown report: title, short intro, ## sections, and a Sources list. Only use facts present in the notes.",
    ],
    ["user", notes],
  ]);
  return {
    messages: [new AIMessage({ content: textOf(r.content), name: "draft" })],
  };
}

async function polish(state: typeof State.State) {
  const notes = textOf(state.messages[0].content);
  const draftText = textOf(state.messages.at(-1)!.content);
  const r = await llm.invoke([
    [
      "system",
      "You are an editor. Improve clarity and flow, remove repetition, and delete any claim not supported by the notes. Return the final Markdown only.",
    ],
    ["user", `NOTES:\n${notes}\n\nDRAFT:\n${draftText}`],
  ]);
  return { messages: [new AIMessage(textOf(r.content))] };
}

export const graph = new StateGraph(State)
  .addNode("draft", draft)
  .addNode("polish", polish)
  .addEdge(START, "draft")
  .addEdge("draft", "polish")
  .addEdge("polish", END)
  .compile();
