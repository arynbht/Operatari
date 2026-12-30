import { useState } from "react";

import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/errors";

/** Stops a run, once the cards it's on have ended or right now; asks which first. */
export function StopRun({ repoPath }: { repoPath: string }) {
  const [asking, setAsking] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const stop = async (finish: boolean) => {
    setStopping(true);
    try {
      const r = await window.operatari.run.stop(repoPath, finish);
      setProblem(r.ok ? null : r.reason);
      if (r.ok && finish) setFinishing(true);
    } catch (err) {
      setProblem(errorMessage(err));
    }
    setStopping(false);
    setAsking(false);
  };
  if (!asking)
    return (
      <div className="space-y-1.5 pt-1">
        <Button size="sm" variant="secondary" onClick={() => setAsking(true)}>
          Stop the run
        </Button>
        {finishing && !problem && (
          <p role="status">
            It stops once the cards it&apos;s on have finished.
          </p>
        )}
        {problem && <p role="alert">Not stopped: {problem}.</p>}
      </div>
    );
  return (
    <div className="space-y-2 pt-1">
      <p className="text-foreground">
        Finish the cards it&apos;s on first? Stopped now, they start over when
        you resume.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          autoFocus
          disabled={stopping}
          onClick={() => void stop(true)}
        >
          Finish, then stop
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={stopping}
          onClick={() => void stop(false)}
        >
          {stopping ? "Stopping…" : "Stop it now"}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={stopping}
          onClick={() => setAsking(false)}
        >
          Keep going
        </Button>
      </div>
    </div>
  );
}
