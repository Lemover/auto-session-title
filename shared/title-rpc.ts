import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

export const MAX_TITLE_LENGTH = 200;

const session = z.object({
  agentId: z.uuid(),
  workspaceId: z.string().min(1),
});

export const previewTitle = defineSubscription({
  name: "title.preview",
  input: session.extend({ attempt: z.number().int().nonnegative() }),
  event: z.object({
    suggestion: z.string().nullable(),
    currentTitle: z.string().nullable(),
    sidebarTitle: z.string().nullable(),
    notice: z.string().nullable(),
  }),
});

export const confirmTitle = defineRpc({
  name: "title.confirm",
  input: session.extend({
    title: z.string().trim().min(1).max(MAX_TITLE_LENGTH).regex(/^[^\u0000-\u001F\u007F-\u009F\u2028\u2029]+$/u),
    currentTitle: z.string().nullable(),
    sidebarTitle: z.string().nullable(),
  }),
  output: z.object({ sidebarUpdated: z.boolean() }),
});
