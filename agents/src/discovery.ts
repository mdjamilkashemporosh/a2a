export interface DiscoveredAgent {
  id: string;
  name: string;
  description: string;
  skills: string[];
  url: string; // JSON-RPC endpoint from the card
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

let cache: { at: number; agents: DiscoveredAgent[] } | null = null;
const TTL_MS = 30_000;

export async function discoverAgents(
  force = false,
): Promise<DiscoveredAgent[]> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.agents;

  const bases = (process.env.AGENT_URLS ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);

  const results = await Promise.allSettled(
    bases.map(async (base) => {
      const res = await fetch(`${base}/.well-known/agent-card.json`, {
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) throw new Error(`${base} returned ${res.status}`);
      const card: any = await res.json();
      return {
        id: slug(card.name),
        name: card.name,
        description: card.description ?? "",
        skills: (card.skills ?? []).map(
          (s: any) => `${s.name}: ${s.description ?? ""}`,
        ),
        url: card.url ?? base,
      } as DiscoveredAgent;
    }),
  );

  const agents: DiscoveredAgent[] = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") agents.push(r.value);
    else
      console.warn(
        `⚠️  discovery failed for ${bases[i]}: ${r.reason?.message ?? r.reason}`,
      );
  });

  console.log(
    `🔎 discovered: ${agents.map((a) => a.name).join(", ") || "(none)"}`,
  );
  cache = { at: Date.now(), agents };
  return agents;
}
