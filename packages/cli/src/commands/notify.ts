import {
  configPath,
  type ProcessRunner,
  type RunEvent,
} from "@arynbht/operatari-runner";

/**
 * Refit 4.20: tell the owner when a run needs them (a card held or asking) or ends,
 * without opening the shell. A desktop notification through what the OS already has
 * (no dependency), plus an optional push to a private topic URL from
 * operatari.json `notify.url` (for example an ntfy topic). A notifier that is missing or
 * fails never breaks the run.
 */
export interface Notice {
  title: string;
  body: string;
}

/** The events worth a notification; everything else is quiet. */
export function noticeFor(e: RunEvent): Notice | undefined {
  const first = (s: string) => s.split("\n")[0] ?? "";
  switch (e.type) {
    case "held":
      return {
        title: `Operatari: ${e.cardId} held`,
        body: `${e.reason}: ${first(e.detail)}`,
      };
    case "question":
      return {
        title: `Operatari: ${e.cardId} needs you`,
        body: first(e.detail),
      };
    case "waiting":
      return {
        title: "Operatari: waiting for you",
        body: `Nothing is left to build until you answer ${e.cardIds.join(", ")}. The run stays open.`,
      };
    case "noticed":
      return e.urgent
        ? {
            title: `Operatari: ${e.cardId} saw a crash or lost data`,
            body: first(e.text),
          }
        : undefined;
    case "full-check":
      return e.result === "failed"
        ? {
            title: "Operatari: the merged code is broken",
            body: `The full check fails. Merged since ${e.passed ? "it last passed" : "the run began"}: ${e.cards.join(", ")}. What failed is in .operatari/run-report.md.`,
          }
        : undefined;
    case "last-look": {
      const broken = (e.findings ?? []).filter((f) => f.severity === "broken");
      return broken.length > 0
        ? {
            title: `Operatari: the ${e.role} found ${broken.length} broken`,
            body: first(broken.map((f) => f.what).join("; ")),
          }
        : undefined;
    }
    case "run-stopped":
      return {
        title: "Operatari: run finished",
        body:
          e.reason === "complete"
            ? "Every card ran. The report is in .operatari/run-report.md."
            : `Stopped: ${e.detail ?? e.reason}. The report is in .operatari/run-report.md.`,
      };
    default:
      return undefined;
  }
}

const TOAST = [
  "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null",
  "$t = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)",
  "$x = $t.GetElementsByTagName('text')",
  "$x.Item(0).AppendChild($t.CreateTextNode($env:OPERATARI_TITLE)) > $null",
  "$x.Item(1).AppendChild($t.CreateTextNode($env:OPERATARI_BODY)) > $null",
  "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Operatari').Show([Windows.UI.Notifications.ToastNotification]::new($t))",
].join("; ");

/**
 * The command that shows a desktop notification on this platform. The text travels in
 * environment variables, never in the command line, so nothing in it is ever run.
 */
export function desktopCommand(
  platform: string,
  n: Notice,
): { bin: string; args: string[]; env: Record<string, string> } {
  const env = { OPERATARI_TITLE: n.title, OPERATARI_BODY: n.body };
  if (platform === "win32")
    return {
      bin: "powershell.exe",
      args: ["-NoProfile", "-NonInteractive", "-Command", TOAST],
      env,
    };
  if (platform === "darwin")
    return {
      bin: "osascript",
      args: [
        "-e",
        'display notification (system attribute "OPERATARI_BODY") with title (system attribute "OPERATARI_TITLE")',
      ],
      env,
    };
  return {
    bin: "notify-send",
    args: ["--app-name=Operatari", n.title, n.body],
    env,
  };
}

export interface NotifierDeps {
  proc: ProcessRunner;
  platform: string;
  env: Readonly<Record<string, string | undefined>>;
  cwd: string;
  /** operatari.json `notify.url`: a private topic to POST each notice to. */
  pushUrl?: string | undefined;
  fetch?: (
    url: string,
    init: { method: string; headers: Record<string, string>; body: string },
  ) => Promise<{ ok: boolean; status: number }>;
}

export interface Notifier {
  notify(n: Notice): void;
  event(e: RunEvent): void;
  /** Says the run started, and why that can't reach the owner when no way does. */
  start(cards: number): Promise<string | undefined>;
  /** Resolves when every notice sent so far has been tried. */
  flush(): Promise<void>;
}

const definedOnly = (
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).filter(
      (e): e is [string, string] => e[1] !== undefined,
    ),
  );

/** What a run says at its start when `Notifier.start` found no way through. */
export const unreachableLine = (why: string): string =>
  `WARNING: no notice can reach you: ${why}. Look at \`operatari status\` yourself, or set "notify": { "url": ... } in operatari.json (docs/start-here.md says how).\n`;

/** `fetch failed` says nothing; what it carries does. */
const causeOf = (e: unknown): string => {
  const { message, cause } = e as { message?: string; cause?: Error };
  return cause?.message ?? message ?? "no reason given";
};

export function createNotifier(d: NotifierDeps): Notifier {
  let queue: Promise<unknown> = Promise.resolve();
  const desktop = async (n: Notice): Promise<string | undefined> => {
    const cmd = desktopCommand(d.platform, n);
    const r = await d.proc.run({
      bin: cmd.bin,
      args: cmd.args,
      cwd: d.cwd,
      env: { ...definedOnly(d.env), ...cmd.env },
      timeoutMs: 15_000,
    });
    if (r.code === 0) return undefined;
    const why = r.timedOut ? "timed out" : r.stderr.trim().split("\n")[0];
    return `this machine shows no notifications (${cmd.bin}: ${why || `exit ${r.code}`})`;
  };
  const push = async (n: Notice): Promise<string | undefined> => {
    if (!d.pushUrl || !d.fetch) return "operatari.json has no notify.url";
    const r = await d.fetch(d.pushUrl, {
      method: "POST",
      headers: { Title: n.title },
      body: n.body,
    });
    return r.ok ? undefined : `notify.url answered ${r.status}`;
  };
  /** Every way to reach the owner, after the notices before it: what is wrong with each. */
  const send = (n: Notice): Promise<Array<string | undefined>> => {
    const sent = queue.then(() =>
      Promise.all(
        [desktop, push].map((way) =>
          way(n).catch((e: unknown) => `sending failed: ${causeOf(e)}`),
        ),
      ),
    );
    queue = sent;
    return sent;
  };
  const notify = (n: Notice) => void send(n);
  return {
    notify,
    async start(cards) {
      const wrong = await send({
        title: "Operatari: run started",
        body: `${cards} card${cards === 1 ? "" : "s"}. You hear from it here when it needs you, and when it ends.`,
      });
      return wrong.includes(undefined) ? undefined : wrong.join("; ");
    },
    event(e) {
      const n = noticeFor(e);
      if (n) notify(n);
    },
    flush: () => queue.then(() => undefined),
  };
}

/** operatari.json `notify.url`, when it is an https URL; anything else is ignored. */
export function pushUrlOf(
  operatariJson: string | undefined,
): string | undefined {
  try {
    const url = (
      JSON.parse(operatariJson ?? "") as { notify?: { url?: unknown } }
    ).notify?.url;
    return typeof url === "string" && url.startsWith("https://")
      ? url
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The text of `operatari notify`: the message argument, else the `message` field of the
 * JSON a Claude Code Notification hook passes on stdin.
 */
export function hookMessage(arg: string | undefined, stdin: string): Notice {
  if (arg && arg.trim()) return { title: "Claude Code", body: arg.trim() };
  try {
    const j = JSON.parse(stdin) as { message?: unknown; title?: unknown };
    return {
      title: typeof j.title === "string" && j.title ? j.title : "Claude Code",
      body:
        typeof j.message === "string" && j.message ? j.message : "needs you",
    };
  } catch {
    return { title: "Claude Code", body: stdin.trim() || "needs you" };
  }
}

/** The real notifier for a repo: the OS's own notifier, plus its `notify.url` if set. */
export async function realNotifier(
  env: Pick<NotifierDeps, "proc" | "platform" | "env"> & {
    fs: { readText(path: string): Promise<string> };
  },
  repo: string,
): Promise<Notifier> {
  const text = await env.fs.readText(configPath(repo)).catch(() => undefined);
  return createNotifier({
    proc: env.proc,
    platform: env.platform,
    env: env.env,
    cwd: repo,
    pushUrl: pushUrlOf(text),
    fetch: (url, init) =>
      fetch(url, { ...init, signal: AbortSignal.timeout(10_000) }),
  });
}
