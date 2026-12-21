import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { generateTitleSuggestion } from "./server/dsh-title.ts";
import { directoryLabel, formatTitle, readPrompt } from "./server/title.ts";
import { confirmTitle, previewTitle } from "./shared/title-rpc.ts";

type Paseo = PluginHandlerContext["paseo"];
type AgentHandle = ReturnType<Paseo["agents"]["ref"]>;
type TimelineOptions = NonNullable<Parameters<AgentHandle["timeline"]["refetch"]>[0]>;
type SessionTarget = { agentId: string; workspaceId: string };

const LEGACY_STATE_KEY = "session-titles.state";
const exec = promisify(execFile);

interface TitleState {
  epoch: string;
  sequence: number;
  directory: string | null;
  task: string | null;
}

function readState(value: unknown): TitleState | undefined {
  if (value === null || typeof value !== "object") return;
  const state = value as Partial<TitleState>;
  if (typeof state.epoch === "string" && Number.isSafeInteger(state.sequence)
    && (state.directory === null || typeof state.directory === "string")
    && (state.task === null || typeof state.task === "string")) {
    return state as TitleState;
  }
}

async function readConversation(
  timeline: AgentHandle["timeline"], previous: TitleState | undefined, signal: AbortSignal,
) {
  let cursor: TimelineOptions["cursor"];
  let directory: string | null | undefined;
  let task: string | null = null;
  const prompts: string[] = [];

  for (;;) {
    signal.throwIfAborted();
    const page = await timeline.refetch({
      direction: cursor ? "before" : "tail",
      limit: 64,
      projection: "projected",
      ...(cursor ? { cursor } : {}),
    });
    if (page.error || (cursor && (page.reset || page.epoch !== cursor.epoch))) {
      throw new Error("Could not read a stable conversation timeline.");
    }

    for (const entry of [...page.entries].reverse()) {
      if (entry.item.type !== "user_message") continue;
      prompts.push(entry.item.text);
      if (directory === undefined || task === null) {
        const prompt = readPrompt(entry.item.text);
        if (directory === undefined) directory = prompt.directory;
        task ??= prompt.task;
      }
    }

    if (!page.hasOlder) break;
    const next = page.startCursor;
    if (!next || (cursor && (next.epoch !== cursor.epoch || next.seq >= cursor.seq))) {
      throw new Error("Could not advance the conversation timeline.");
    }
    cursor = next;
  }

  return {
    directory: directory === undefined ? previous?.directory ?? null : directory,
    task: task ?? previous?.task ?? null,
    prompts: prompts.reverse(),
  };
}

async function renameAgent(id: string, title: string, signal: AbortSignal) {
  try {
    // The 0.16 SDK exposes timeline and metadata writes. The CLI exposes agent names.
    const home = process.env.PASEO_HOME;
    await exec("paseo", ["agent", "update", id, `--name=${title}`, "--json", ...(home ? ["--home", home] : [])], {
      signal,
      timeout: 15_000,
    });
  } catch {
    throw new Error("The Paseo CLI could not rename this session.");
  }
}

async function currentSession(paseo: Paseo, target: SessionTarget) {
  const handle = paseo.agents.ref(target.agentId);
  const snapshot = (await handle.refresh())?.agent;
  if (!snapshot || snapshot.archivedAt || snapshot.background || snapshot.workspaceId !== target.workspaceId) {
    throw new Error("This session is no longer open in this workspace.");
  }
  return { handle, snapshot };
}

async function isOnlyActiveSession(paseo: Paseo, target: SessionTarget): Promise<boolean> {
  let cursor: string | undefined;
  let found = false;
  do {
    const page = await paseo.agents.list({ scope: "active", page: { limit: 200, cursor } });
    for (const { agent } of page.entries) {
      if (agent.workspaceId !== target.workspaceId || agent.archivedAt || agent.background) continue;
      if (agent.id !== target.agentId) return false;
      found = true;
    }
    const next = page.pageInfo.hasMore ? page.pageInfo.nextCursor : null;
    if (page.pageInfo.hasMore && (!next || next === cursor)) return false;
    cursor = next ?? undefined;
  } while (cursor);
  return found;
}

export default function contribute(server: PluginServerContext) {
  const lifetime = new AbortController();
  const saving = new Set<string>();

  server.handle(previewTitle, async (target, { paseo, push, signal }) => {
    const { handle, snapshot } = await currentSession(paseo, target);
    const previous = readState(snapshot.metadata?.[LEGACY_STATE_KEY]);
    const [conversation, workspace, onlySession] = await Promise.all([
      readConversation(handle.timeline, previous, signal),
      paseo.workspaces.ref(target.workspaceId).refresh(),
      isOnlyActiveSession(paseo, target),
    ]);
    if (signal.aborted) return;
    const defaultDirectory = directoryLabel(snapshot.cwd) ?? "workspace";
    let { directory, task } = conversation;
    let notice: string | null = null;
    if (conversation.prompts.length > 0) {
      try {
        ({ directory, task } = await generateTitleSuggestion(conversation.prompts, defaultDirectory, signal));
      } catch (error) {
        if (signal.aborted) return;
        notice = error instanceof Error && "code" in error && error.code === "ENOENT"
          ? "dsh was not found on the Paseo host. Using local title rules."
          : "dsh could not generate a title. Using local title rules.";
      }
    }
    const label = (directory && directoryLabel(directory)) || defaultDirectory;
    const workspaceDirectory = workspace?.workspaceDirectory ? directoryLabel(workspace.workspaceDirectory) : null;
    const prefix = label === workspace?.name || label === workspaceDirectory ? null : label;
    await push({
      suggestion: task ? formatTitle(prefix, task) : null,
      currentTitle: snapshot.title ?? null,
      sidebarTitle: onlySession && workspace && !workspace.archivingAt ? workspace.name : null,
      notice,
    });
  });

  server.handle(confirmTitle, async (input, { paseo }) => {
    if (saving.has(input.agentId)) throw new Error("This session title is already being saved.");
    saving.add(input.agentId);
    try {
      const { snapshot } = await currentSession(paseo, input);
      const title = snapshot.title ?? null;
      if (title !== input.title) {
        if (title !== input.currentTitle) throw new Error("The session title changed. Reopen this editor and try again.");
        await renameAgent(input.agentId, input.title, lifetime.signal);
      }

      if (input.sidebarTitle !== null && !lifetime.signal.aborted) {
        try {
          if (await isOnlyActiveSession(paseo, input)) {
            const workspace = paseo.workspaces.ref(input.workspaceId);
            const current = await workspace.refresh();
            if (current?.name === input.sidebarTitle && !current.archivingAt && !lifetime.signal.aborted) {
              if (current.name !== input.title) await workspace.setTitle(input.title);
              return { sidebarUpdated: true };
            }
          }
        } catch {
          console.warn(`Could not update the sidebar title for workspace ${input.workspaceId}.`);
        }
      }
      return { sidebarUpdated: false };
    } finally {
      saving.delete(input.agentId);
    }
  });

  return () => lifetime.abort();
}
