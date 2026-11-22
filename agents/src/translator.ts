import {
  StateGraph,
  MessagesAnnotation,
  START,
  END,
} from "@langchain/langgraph";
import { AIMessage } from "@langchain/core/messages";
import { llm, textOf } from "./llm.js";

export const graph = new StateGraph(MessagesAnnotation)
  .addNode("translate", async (s) => {
    const r = await llm.invoke([
      [
        "system",
        "You are a translator. Follow the instruction and return only the translation.",
      ],
      ["user", textOf(s.messages.at(-1)!.content)],
    ]);
    return { messages: [new AIMessage(textOf(r.content))] };
  })
  .addEdge(START, "translate")
  .addEdge("translate", END)
  .compile();
