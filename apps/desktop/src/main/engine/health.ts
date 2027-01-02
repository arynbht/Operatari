// What Health reads: the checklist, and what in the setup no longer fits the code. The
// kit's script compares those two in a process of its own, and changes nothing.
import { resolve } from "node:path";

import {
  createProcessRunner,
  type ProcessRunner,
  readSetup,
} from "@arynbht/operatari-runner";

import {
  ChecklistRequest,
  ChecklistView,
  IpcChannel,
  SetupRequest,
  SetupView,
} from "../../shared/ipc";
import { readChecklist } from "./checklist";
import { runEnv } from "./run-start";

export class SetupCheck {
  private readonly going = new Map<string, Promise<SetupView>>();

  constructor(
    private readonly appPath: string,
    private readonly proc: ProcessRunner = createProcessRunner(),
  ) {}

  /** Joins the repo's comparison that runs, if one does. */
  read(repo: string): Promise<SetupView> {
    const running = this.going.get(repo);
    if (running) return running;
    const started = readSetup(this.proc, repo, {
      checkout: resolve(this.appPath, "../.."),
      // The packaged app's own binary can't run as Node (electron-builder.yml, runAsNode).
      node: "node",
      env: runEnv(process.env),
    }).finally(() => this.going.delete(repo));
    this.going.set(repo, started);
    return started;
  }
}

export function registerHealth(
  ipc: {
    handle(channel: string, fn: (e: unknown, raw: unknown) => unknown): void;
  },
  registered: (asked: string) => Promise<string>,
  setup: SetupCheck,
): void {
  ipc.handle(IpcChannel.ChecklistGet, async (_e, raw) => {
    const { repoPath } = ChecklistRequest.parse(raw);
    return ChecklistView.parse(await readChecklist(await registered(repoPath)));
  });
  ipc.handle(IpcChannel.SetupGet, async (_e, raw) => {
    const { repoPath } = SetupRequest.parse(raw);
    return SetupView.parse(await setup.read(await registered(repoPath)));
  });
}
