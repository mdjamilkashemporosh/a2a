import { randomUUID } from "node:crypto";

function extractText(result: any): string {
  for (const art of result?.artifacts ?? [])
    for (const p of art.parts ?? [])
      if (p.kind === "text" && p.text) return p.text;
  for (const p of result?.status?.message?.parts ?? [])
    if (p.kind === "text" && p.text) return p.text;
  throw new Error("No text in A2A result");
}

export async function callAgent(url: string, text: string): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: randomUUID(),
      method: "message/send",
      params: {
        message: {
          kind: "message",
          role: "user",
          parts: [{ kind: "text", text }],
          messageId: randomUUID(),
        },
      },
    }),
  });
  const json: any = await res.json();
  if (json.error)
    throw new Error(`A2A ${json.error.code}: ${json.error.message}`);
  const result = json.result;
  if (result?.status?.state === "failed")
    throw new Error(extractText(result) || "Agent failed");
  return extractText(result);
}
