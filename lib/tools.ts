// Lookups the AI may call. Each one is limited to the client the question is about.

import type { DeskState } from "./desk.ts";
import type { Source } from "./search.ts";

export const TOOL_DECLARATIONS = [
  {
    name: "get_client_profile",
    description: "Get the selected client's profile: name, city, investment goal and adviser.",
    parameters: { type: "object", properties: { clientId: { type: "string", description: "The selected client's id." } }, required: ["clientId"] },
  },
  {
    name: "list_deals",
    description: "List the selected client's property deals with price and current stage.",
    parameters: { type: "object", properties: { clientId: { type: "string", description: "The selected client's id." } }, required: ["clientId"] },
  },
];

export interface ToolResult {
  response: Record<string, unknown>;
  sources: Source[];
}

const aud = (n: number) => `$${n.toLocaleString("en-US")}`;

export function executeTool(s: DeskState, allowedClientId: string, name: string, args: Record<string, unknown>): ToolResult {
  if (name !== "get_client_profile" && name !== "list_deals") return { response: { error: `Unknown lookup "${name}".` }, sources: [] };
  if (args.clientId !== allowedClientId) return { response: { error: "Only the selected client's records are available." }, sources: [] };

  if (name === "get_client_profile") {
    const c = s.clients.find((x) => x.id === allowedClientId)!;
    const source: Source = {
      id: `profile:${c.id}`,
      kind: "Profile",
      label: "Client profile",
      text: `${c.name}, ${c.city}. Goal: ${c.goal}. Adviser: ${c.adviser}.`,
    };
    return { response: { sourceId: source.id, profile: source.text }, sources: [source] };
  }

  const sources: Source[] = s.deals
    .filter((d) => d.clientId === allowedClientId)
    .map((d) => ({ id: `deal:${d.id}`, kind: "Deal", label: `Deal ${d.id}`, text: `${d.property}, ${aud(d.priceAud)}, stage: ${d.stage}` }));
  return { response: { deals: sources.map((x) => ({ sourceId: x.id, deal: x.text })) }, sources };
}
