import { useEffect, useState } from "react";

import { Card } from "@/components/ui/card";
import { errorMessage } from "@/lib/errors";

import type { SetupGap, SetupView } from "../../shared/ipc";
import { Inline } from "./Inline";

/** Compared when Health opens and on each Reload, never on a poll: it can take seconds. */
function useSetup(repoPath: string, reload: number): SetupView | null {
  const [view, setView] = useState<SetupView | null>(null);
  useEffect(() => {
    let active = true;
    window.operatari.setup.get(repoPath).then(
      (next) => active && setView(next),
      (err: unknown) =>
        active && setView({ ok: false, reason: errorMessage(err) }),
    );
    return () => {
      active = false;
    };
  }, [repoPath, reload]);
  return view;
}

export const NO_LONGER_FITS = "Setup no longer fits the code";

export function SetupGapList({ gaps }: { gaps: SetupGap[] }) {
  return (
    <ul className="divide-y divide-foreground/10">
      {gaps.map((gap) => (
        <li
          key={`${gap.part} ${gap.say}`}
          className="flex items-baseline gap-4 px-4 py-2.5 text-sm"
        >
          <span className="min-w-0 flex-1 break-words font-medium">
            <Inline text={gap.say} />
          </span>
          <code className="shrink-0 select-all">/setup {gap.part}</code>
        </li>
      ))}
    </ul>
  );
}

/** What in the setup no longer fits the code, with the command that settles each. */
export function SetupGaps({
  repoPath,
  reload,
}: {
  repoPath: string;
  /** Another number compares again. */
  reload: number;
}) {
  const view = useSetup(repoPath, reload);
  if (!view) return null;
  if (!view.ok)
    return (
      <p className="text-sm text-muted-foreground">
        Can&apos;t tell whether the setup still fits the code: {view.reason}.
      </p>
    );
  if (view.gaps.length === 0) return null;
  return (
    <section aria-labelledby="setup-gaps" className="space-y-2">
      <h3 id="setup-gaps" className="text-[17px] font-semibold">
        {NO_LONGER_FITS}
      </h3>
      <p className="text-sm text-muted-foreground">
        This stops nothing. Run the command beside a line in Claude Code to
        settle it.
      </p>
      <Card className="border-0 bg-need-tint">
        <SetupGapList gaps={view.gaps} />
      </Card>
    </section>
  );
}
