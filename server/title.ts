const DIRECTORY_SUBJECT = /(?:(?:set|change|switch)[ \t]+)?(?:(?:your|the|my|current)[ \t]+)*(?:working[ \t]+directory|workdir|cwd)\b|(?:\u5207\u6362|\u8BBE\u7F6E)?(?:\u4F60\u7684|\u5F53\u524D|\u672C\u6B21\u7684)?\u5DE5\u4F5C\u76EE\u5F55/;
const DIRECTORY_VALUE = /default[ \t]+working[ \t]+directory\b|\u9ED8\u8BA4(?:\u5DE5\u4F5C\u76EE\u5F55|\u76EE\u5F55)?|`[^`\n]+`|"[^"\n]+"|'[^'\n]+'|\u201C[^\u201D\n]+\u201D|\u300C[^\u300D\n]+\u300D|(?:[A-Za-z]:)?[\w.~/\\-]+/;
const DIRECTORY_DECLARATION = new RegExp([
  /(?:^|(?<=[.!?;,\u3002\uFF01\uFF1F\uFF1B\uFF0C]))[ \t]*(?:[-*][ \t]+)?(?:please[ \t]+|\u8BF7[ \t]*)?/.source,
  `(?:${DIRECTORY_SUBJECT.source})`,
  /[ \t]*(?:is\b|to\b|[:=\uFF1A]|\u662F|\u4E3A)[ \t]*/.source,
  `(${DIRECTORY_VALUE.source})`,
].join(""), "gimu");
const DEFAULT_DIRECTORY = /^(?:default(?: working directory)?|\u9ED8\u8BA4(?:\u5DE5\u4F5C\u76EE\u5F55|\u76EE\u5F55)?|\.[/\\]?)$/iu;
const REQUEST_PREFIX = /^(?:(?:please|(?:can|could|would) you|(?:i want|i need) (?:you )?to)\b[ \t]*|(?:\u4F60(?:\u53EF\u4EE5)?|\u8BF7|\u5E2E\u6211|\u9EBB\u70E6|\u6211(?:\u60F3|\u9700\u8981))\s*)+/iu;
const LEADING_CLAUSE = /^(?:[>#*\s-]+|\d+[.)]\s+)/u;
const REFERENCE = /^(?:this|that|it|the (?:above|same|previous)|as (?:above|discussed|planned))\b|^(?:\u8FD9|\u90A3|\u5B83|\u4E0A(?:\u9762|\u4E00)|\u524D\u9762|\u521A\u624D)/iu;
const FOLLOW_UP = /^(?:ok(?:ay)?|yes|no|thanks|thank you|continue|go ahead|proceed|do it|try again|what about it|why|how so|\u597D(?:\u7684|\u5427)?|\u55EF+|\u5BF9(?:\u7684)?|\u662F(?:\u7684)?|\u53EF\u4EE5|\u6536\u5230|\u786E\u8BA4|\u8C22\u8C22|\u7EE7\u7EED(?:\u5427|\u6267\u884C|\u505A\u4E0B\u53BB)?|\u4E0B\u4E00\u6B65|\u7167\u505A|\u6267\u884C\u5427|\u5F00\u59CB\u5427|\u4E3A\u4EC0\u4E48|\u7136\u540E\u5462)(?:\s+please)?$/iu;
const ACTION = /^(?:analy[sz]e|audit|build|check|compare|debug|document|explain|find|fix|implement|inspect|investigate|optimi[sz]e|read|remove|rename|reproduce|review|run|summari[sz]e|test|trace|update|verify|write)\b|^(?:\u5206\u6790|\u5BF9\u6BD4|\u5B9E\u73B0|\u590D\u73B0|\u6D4B\u8BD5|\u91CD\u6784|\u4FEE\u590D|\u4FEE\u6539|\u5B9A\u4F4D|\u89E3\u91CA|\u8C03\u8BD5|\u6392\u67E5|\u68C0\u67E5|\u9A8C\u8BC1|\u8FD0\u884C|\u9605\u8BFB|\u8865\u5145|\u751F\u6210|\u6574\u7406|\u67E5\u627E|\u4F18\u5316|\u5199|\u8DD1)/iu;
const FOLLOW_UP_FILLER = /^(?:again\b|\u4E00\u4E0B|\u4E00\u904D|\u4E00\u6B21)\s*/iu;
const CONTINUATION_PREFIX = /^(?:keep|continue|also)\s+(?:to\s+)?|^(?:\u7136\u540E|\u7EE7\u7EED|\u518D|\u4E5F)\s*/iu;
const CONTINUATION = /^(?:continue|go ahead|proceed)\s+(?:with|as)\b|^(?:\u7167|\u6309(?:\u7167)?)(?:\u521A\u624D|\u4E0A\u9762|\u524D\u9762|\u539F)|^(?:\u7EE7\u7EED|\u518D)(?:\u8FD9|\u90A3|\u521A\u624D|\u524D\u9762)/iu;
const GENERIC_SUBJECT = /^(?:(?:the )?(?:code|implementation|tests|task|issue)|\u4EE3\u7801|\u5B9E\u73B0|\u6D4B\u8BD5|\u4EFB\u52A1|\u95EE\u9898)$/iu;

export function directoryLabel(path: string): string | null {
  const cleaned = path.trim()
    .replace(/^[`"'\u201C\u300C]|[`"'\u201D\u300D]$/gu, "")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .trim();
  if (DEFAULT_DIRECTORY.test(cleaned.replace(/[ \t]+/gu, " "))) return null;
  return cleaned.split(/[/\\]+/u).filter(Boolean).at(-1) ?? null;
}

export function readPrompt(text: string): { directory: string | null | undefined; task: string | null } {
  const body = text
    .replace(/<(INSTRUCTIONS|environment_context)\b[^>]*>[\s\S]*?<\/\1>/giu, "")
    .replace(/^[ \t]*#+[ \t]+AGENTS\.md instructions[ \t]*$/gimu, "")
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gmu, "")
    .replace(/^[ \t]*>[^\n]*/gmu, "");

  // Undefined means no declaration. A null value explicitly restores the default.
  let directory: string | null | undefined;
  const taskText = body.replace(DIRECTORY_DECLARATION, (_declaration, path: string) => {
    directory = directoryLabel(path.replace(/([\w-])\.$/u, "$1"));
    return "\n";
  });

  const phrases = taskText.split(/[\r\n!?;,\u3002\uFF01\uFF1F\uFF1B\uFF0C]+|\.(?=\s|$)/u)
    .map((clause) => clause.replace(/\s+/gu, " ").replace(/[`*\p{Cc}\p{Cf}]/gu, "").trim()
      .replace(LEADING_CLAUSE, "").replace(REQUEST_PREFIX, "").trim())
    .filter(isTaskPhrase);
  const phrase = phrases.find((part) => ACTION.test(part.replace(CONTINUATION_PREFIX, ""))) ?? phrases[0];
  const task = phrase?.replace(CONTINUATION_PREFIX, "");
  const action = task?.match(ACTION)?.[0];
  const subject = task?.slice(action?.length ?? 0).trim()
    .replace(FOLLOW_UP_FILLER, "")
    .replace(/^(?:the (?:behavior|implementation|details|usage) of |a detailed explanation of )/iu, "")
    .replace(/\s*\u7684\u5177\u4F53\u5B9E\u73B0$/u, "");
  const separator = action && (/^[a-z]/iu.test(action) || /^[a-z0-9_]/iu.test(subject ?? "")) ? " " : "";
  const title = action && subject ? `${action}${separator}${subject}` : task;
  return { directory, task: title ? shorten(title, 56) : null };
}

function isTaskPhrase(phrase: string): boolean {
  if (!phrase || FOLLOW_UP.test(phrase) || CONTINUATION.test(phrase) || REFERENCE.test(phrase)) return false;
  const subject = phrase.replace(CONTINUATION_PREFIX, "").replace(ACTION, "").trim()
    .replace(FOLLOW_UP_FILLER, "");
  const specific = /\b(?:[a-z]+_[a-z0-9_]+|[a-z]+[A-Z][a-z]+|[A-Z]{2,})\b/u.test(subject);
  return subject.length > 0 && !GENERIC_SUBJECT.test(subject) && (specific || !REFERENCE.test(subject));
}

function shorten(text: string, limit: number): string {
  const characters = [...text];
  if (characters.length <= limit) return text;
  const clipped = characters.slice(0, limit - 1).join("").trimEnd();
  const lastSpace = clipped.lastIndexOf(" ");
  const partialWord = /[a-z0-9_]$/iu.test(clipped) && /^[a-z0-9_]/iu.test(characters[limit - 1]);
  return `${partialWord && lastSpace >= limit / 2 ? clipped.slice(0, lastSpace) : clipped}\u2026`;
}

const MAX_TASK_LENGTH = 32;

export function formatTitle(directory: string | null, task: string): string {
  if (directory === null) return shorten(task, MAX_TASK_LENGTH);
  const characters = [...directory];
  const label = characters.length <= 30 ? directory
    : `${characters.slice(0, 14).join("")}\u2026${characters.slice(-15).join("")}`;
  return `${label}: ${shorten(task, Math.min(MAX_TASK_LENGTH, 60 - [...label].length - 2))}`;
}
