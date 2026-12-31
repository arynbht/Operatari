import { describe, expect, it } from "vitest";

import type {
  ProcessResult,
  ProcessSpec,
  RunEvent,
} from "@arynbht/operatari-runner";

import {
  createNotifier,
  desktopCommand,
  hookMessage,
  noticeFor,
  pushUrlOf,
} from "./notify.js";

const ok = { code: 0, stdout: "", stderr: "", timedOut: false };

describe("notifications (refit 4.20)", () => {
  it("notifies on a hold, a question and the run's end, and on nothing else", () => {
    const events: RunEvent[] = [
      { type: "card-started", cardId: "T-1" },
      {
        type: "held",
        cardId: "T-1",
        reason: "checks-failed-twice",
        detail: "tests\nmore",
      },
      { type: "question", cardId: "T-2", detail: "which table?" },
      { type: "merged", cardId: "T-3", sha: "abc" },
      { type: "run-stopped", reason: "complete" },
    ];
    expect(events.map((e) => noticeFor(e)?.title)).toEqual([
      undefined,
      "Operatari: T-1 held",
      "Operatari: T-2 needs you",
      undefined,
      "Operatari: run finished",
    ]);
    expect(noticeFor(events[1]!)?.body).toBe("checks-failed-twice: tests");
  });

  it("tells at once that the merged code is broken, and nothing about a check that passed", () => {
    const check = { type: "full-check" as const, cards: ["T-1", "T-2"] };
    expect(noticeFor({ ...check, result: "passed" })).toBeUndefined();
    expect(noticeFor({ ...check, result: "started" })).toBeUndefined();
    const failed = noticeFor({ ...check, result: "failed", passed: "abc" });
    expect(failed?.title).toBe("Operatari: the merged code is broken");
    expect(failed?.body).toContain("Merged since it last passed: T-1, T-2");
  });

  it("uses each OS's own notifier and keeps the text out of the command line", () => {
    const n = { title: "T; rm -rf", body: "$(boom)" };
    for (const platform of ["win32", "darwin", "linux"]) {
      const c = desktopCommand(platform, n);
      expect(c.env).toEqual({
        OPERATARI_TITLE: n.title,
        OPERATARI_BODY: n.body,
      });
      if (platform !== "linux") expect(c.args.join(" ")).not.toContain("boom");
    }
    expect(desktopCommand("win32", n).bin).toBe("powershell.exe");
    expect(desktopCommand("darwin", n).bin).toBe("osascript");
    expect(desktopCommand("linux", n)).toMatchObject({
      bin: "notify-send",
      args: ["--app-name=Operatari", n.title, n.body],
    });
  });

  it("sends each notice once, to the desktop and the push URL, and survives both failing", async () => {
    const ran: ProcessSpec[] = [];
    const posted: Array<{ url: string; body: string }> = [];
    const n = createNotifier({
      proc: {
        run: (s) => {
          ran.push(s);
          return Promise.reject(new Error("notify-send: not found"));
        },
      },
      platform: "linux",
      env: { PATH: "/bin", EMPTY: undefined },
      cwd: "/r",
      pushUrl: "https://ntfy.example/topic",
      fetch: (url, init) => {
        posted.push({ url, body: init.body });
        return Promise.reject(new Error("offline"));
      },
    });
    n.event({ type: "question", cardId: "T-2", detail: "which table?" });
    n.event({ type: "note", cardId: "T-2", detail: "quiet" });
    await expect(n.flush()).resolves.toBeUndefined();
    expect(ran).toHaveLength(1);
    expect(ran[0]?.env).toMatchObject({
      PATH: "/bin",
      OPERATARI_BODY: "which table?",
    });
    expect(ran[0]?.env && "EMPTY" in ran[0].env).toBe(false);
    expect(posted).toEqual([
      { url: "https://ntfy.example/topic", body: "which table?" },
    ]);
  });

  it("says why at the start when no way reaches the owner, and nothing when one does", async () => {
    const start = (over: {
      desktop?: Partial<ProcessResult>;
      push?: () => Promise<{ ok: boolean; status: number }>;
    }) =>
      createNotifier({
        proc: {
          run: () =>
            Promise.resolve({
              code: 0,
              stdout: "",
              stderr: "",
              timedOut: false,
              ...over.desktop,
            }),
        },
        platform: "linux",
        env: {},
        cwd: "/r",
        ...(over.push
          ? { pushUrl: "https://ntfy.example/t", fetch: over.push }
          : {}),
      }).start(2);
    const none = { code: 1, stderr: "spawn notify-send ENOENT" };
    expect(await start({})).toBeUndefined();
    expect(
      await start({
        desktop: none,
        push: () => Promise.resolve({ ok: true, status: 200 }),
      }),
    ).toBeUndefined();
    expect(await start({ desktop: none })).toBe(
      "this machine shows no notifications (notify-send: spawn notify-send ENOENT); operatari.json has no notify.url",
    );
    expect(
      await start({
        desktop: none,
        push: () => Promise.resolve({ ok: false, status: 403 }),
      }),
    ).toContain("notify.url answered 403");
    expect(
      await start({
        desktop: none,
        push: () =>
          Promise.reject(
            new TypeError("fetch failed", { cause: new Error("ENOTFOUND") }),
          ),
      }),
    ).toContain("sending failed: ENOTFOUND");
  });

  it("tells a crash or lost data at once, and leaves the rest for the bugs file", () => {
    const seen = {
      type: "noticed" as const,
      cardId: "T-1",
      by: "builder" as const,
    };
    expect(noticeFor({ ...seen, text: "a dead link" })).toBeUndefined();
    expect(
      noticeFor({ ...seen, text: "[data loss] a reset", urgent: true }),
    ).toEqual({
      title: "Operatari: T-1 saw a crash or lost data",
      body: "[data loss] a reset",
    });
  });

  it("pushes nowhere without an https notify.url", () => {
    expect(pushUrlOf('{"notify":{"url":"https://ntfy.sh/x"}}')).toBe(
      "https://ntfy.sh/x",
    );
    expect(pushUrlOf('{"notify":{"url":"http://ntfy.sh/x"}}')).toBeUndefined();
    expect(pushUrlOf("not json")).toBeUndefined();
    expect(pushUrlOf(undefined)).toBeUndefined();
    void ok;
  });

  it("reads a Claude Code Notification hook's message from stdin", () => {
    expect(
      hookMessage(undefined, '{"message":"Claude needs your permission"}'),
    ).toEqual({
      title: "Claude Code",
      body: "Claude needs your permission",
    });
    expect(hookMessage("done", "")).toEqual({
      title: "Claude Code",
      body: "done",
    });
    expect(hookMessage(undefined, "plain text")).toEqual({
      title: "Claude Code",
      body: "plain text",
    });
  });
});
