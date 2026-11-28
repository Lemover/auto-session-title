import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { PluginHandlerContext, PluginHookContext, PluginHookEvents, PluginServerContext } from "@getpaseo/plugin/server";
import { directoryLabel, formatTitle, readPrompt } from "./server/title.ts";

type AgentHandle = ReturnType<PluginHandlerContext["paseo"]["agents"]["ref"]>;
type TimelineOptions = NonNullable<Parameters<AgentHandle["timeline"]["refetch"]>[0]>;
type Turn = PluginHookEvents["agent.turn.before"];

const STATE_KEY = "session-titles.state";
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

async function readRecentPrompts(timeline: AgentHandle["timeline"], previous: TitleState | undefined) {
  let cursor: TimelineOptions["cursor"];
  let newest: Pick<TitleState, "epoch" | "sequence"> | undefined;
  let directory: string | null | undefined;
  let task: string | null = null;

  function result() {
    if (!newest) return;
    return {
      ...newest,
      directory: directory === undefined ? previous?.directory ?? null : directory,
      task: task ?? previous?.task ?? null,
    };
  }

  for (;;) {
    const page = await timeline.refetch({
      direction: cursor ? "before" : "tail",
      limit: 64,
      projection: "projected",
      ...(cursor ? { cursor } : {}),
    });
    if (page.error || (cursor && page.reset)) throw new Error("Could not read a stable conversation timeline.");
    const { epoch } = page;

    for (const entry of [...page.entries].reverse()) {
      if (entry.item.type !== "user_message") continue;
      if (previous?.epoch === epoch && entry.seqEnd <= previous.sequence) return result();
      newest ??= { epoch, sequence: entry.seqEnd };
      const prompt = readPrompt(entry.item.text);
      if (directory === undefined) directory = prompt.directory;
      task ??= prompt.task;
      if (directory !== undefined && task) return result();
    }

    if (!page.hasOlder) return result();
    const next = page.startCursor;
    if (!next || (cursor && (next.epoch !== cursor.epoch || next.seq >= cursor.seq))) {
      throw new Error("Could not advance the conversation timeline.");
    }
    cursor = next;
  }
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
    throw new Error("The Paseo CLI could not update the agent name.");
  }
}

async function updateTitle(id: string, paseo: PluginHandlerContext["paseo"], signal: AbortSignal) {
  if (signal.aborted) return;
  const agent = paseo.agents.ref(id);
  const original = (await agent.refresh())?.agent;
  if (!original || original.archivedAt) return;
  const previous = readState(original.metadata?.[STATE_KEY]);
  const state = await readRecentPrompts(agent.timeline, previous);
  if (!state || signal.aborted) return;

  const current = (await agent.refresh())?.agent;
  if (!current || current.archivedAt || current.lastUserMessageAt !== original.lastUserMessageAt || signal.aborted) return;
  const directory = state.directory ?? directoryLabel(current.cwd) ?? "workspace";
  if (state.task && (state.task !== previous?.task || state.directory !== previous?.directory)) {
    const title = formatTitle(directory, state.task);
    if (current.title !== title && current.title === original.title) await renameAgent(id, title, signal);
  }
  if (!signal.aborted) await agent.setMetadata({ [STATE_KEY]: { ...state } });
}

export default function contribute(server: PluginServerContext) {
  const lifetime = new AbortController();
  const running = new Map<string, Promise<void>>();

  async function onTurn({ agent }: Turn, { paseo }: PluginHookContext) {
    if (agent.background || agent.parentAgentId || lifetime.signal.aborted) return;
    const id = agent.id;
    const job = (running.get(id) ?? Promise.resolve())
      .then(() => updateTitle(id, paseo, lifetime.signal))
      .catch((error: unknown) => {
        if (!lifetime.signal.aborted) console.warn(`Could not name agent ${id}: ${String(error)}`);
      });
    running.set(id, job);
    void job.then(() => {
      if (running.get(id) === job) running.delete(id);
    });
  }

  const removeBefore = server.addHook("agent.turn.before", onTurn);
  const removeAfter = server.addHook("agent.turn.after", onTurn);
  return () => {
    lifetime.abort();
    removeBefore();
    removeAfter();
  };
}
