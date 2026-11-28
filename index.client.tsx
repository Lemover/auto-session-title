import type { PluginButtonRegistration, PluginClientContext } from "@getpaseo/plugin/client";
import { SessionTitlePopover } from "./client/session-title-popover.tsx";

type AgentPage = Awaited<ReturnType<PluginClientContext["paseo"]["agents"]["list"]>>;
type Agent = AgentPage["entries"][number]["agent"];

export default function contribute(client: PluginClientContext) {
  const lifetime = new AbortController();
  const agents = client.paseo.agents;
  const pills = new Map<string, { workspaceId: string; button: PluginButtonRegistration }>();
  let subscription: AgentPage["subscription"];
  let unsubscribe: (() => void) | undefined;
  let changesDuringSnapshot: Set<string> | undefined;

  function removePill(id: string) {
    pills.get(id)?.button.remove();
    pills.delete(id);
  }

  function showPill(agent: Agent) {
    const workspaceId = agent.archivedAt || agent.background ? undefined : agent.workspaceId;
    const existing = pills.get(agent.id);
    if (existing && existing.workspaceId !== workspaceId) removePill(agent.id);
    if (!workspaceId || pills.has(agent.id)) return;

    const button = client.addComposerPill({
      id: "session-title",
      agentId: agent.id,
      workspaceId,
      button: {
        title: "Session title",
        icon: "Pencil",
        behavior: { kind: "popover", Content: SessionTitlePopover },
      },
    });
    pills.set(agent.id, { workspaceId, button });
  }

  function report(error: unknown) {
    if (!lifetime.signal.aborted) console.warn("Could not load session title buttons.", error);
  }

  async function syncPills(first: AgentPage) {
    const changed = new Set<string>();
    changesDuringSnapshot = changed;
    const seen = new Set<string>();
    let page = first;
    let cursor: string | undefined;
    try {
      while (!lifetime.signal.aborted && changesDuringSnapshot === changed) {
        for (const { agent } of page.entries) {
          seen.add(agent.id);
          if (!changed.has(agent.id)) showPill(agent);
        }
        if (!page.pageInfo.hasMore) {
          for (const id of pills.keys()) if (!seen.has(id) && !changed.has(id)) removePill(id);
          return;
        }
        const next = page.pageInfo.nextCursor;
        if (!next || next === cursor) throw new Error("Could not advance the active session list.");
        cursor = next;
        page = await agents.list({ scope: "active", page: { limit: 200, cursor }, signal: lifetime.signal });
      }
    } finally {
      if (changesDuringSnapshot === changed) changesDuringSnapshot = undefined;
    }
  }

  void agents.list({ scope: "active", page: { limit: 200 }, subscribe: {}, signal: lifetime.signal })
    .then(async (first) => {
      subscription = first.subscription;
      if (lifetime.signal.aborted) {
        await subscription.release();
        return;
      }
      unsubscribe = subscription.subscribe({
        snapshot: (page) => { void syncPills(page).catch(report); },
        update: (message) => {
          if (lifetime.signal.aborted || message.type !== "agent_update") return;
          const update = message.payload;
          if (update.kind === "remove") {
            changesDuringSnapshot?.add(update.agentId);
            removePill(update.agentId);
          } else {
            changesDuringSnapshot?.add(update.agent.id);
            showPill(update.agent);
          }
        },
        error: report,
      });
    }).catch(report);

  return async () => {
    lifetime.abort();
    unsubscribe?.();
    for (const id of pills.keys()) removePill(id);
    await subscription?.release();
  };
}
