import { Check, PenLine, Plus, Puzzle, Users } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  countOf,
  type Discipline,
  type DisciplineSkill,
  find,
  type Show,
  type SkillState,
  type Stage,
} from "@/lib/disciplines";
import type { Tone } from "@/lib/now-cards";

import { Page } from "./Page";

// Every job of a one-person software company, with the best skills for each. It reads
// skills/disciplines.json, built into the app, so it is the same for every repo.

const STATES: Record<SkillState, { word: string; Icon: typeof Check }> = {
  yours: { word: "Yours", Icon: Check },
  "built-in": { word: "Built in", Icon: Puzzle },
  "to-add": { word: "Add when needed", Icon: Plus },
  "to-write": { word: "None exists, we'd write it", Icon: PenLine },
};

const SHOWS: { id: Show; label: string }[] = [
  { id: "all", label: "All" },
  { id: "person", label: "Needs someone else" },
  { id: "to-write", label: "Needs a skill written" },
];

const SAYS = {
  tone: "next" as Tone,
  headline: `${countOf("all")} jobs, from first client to switch-off.`,
};

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring";

function Key() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1">
      {Object.values(STATES).map(({ word, Icon }) => (
        <li key={word} className="flex items-center gap-1.5">
          <Icon className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden />
          {word}
        </li>
      ))}
    </ul>
  );
}

function Skill({ skill }: { skill: DisciplineSkill }) {
  const { word, Icon } = STATES[skill.state];
  return (
    <li className="flex gap-2">
      <Icon
        className="mt-[3px] h-3.5 w-3.5 shrink-0"
        strokeWidth={2.5}
        aria-hidden
      />
      <span className="min-w-0 break-words">
        <span className="sr-only">{word}: </span>
        {skill.url ? (
          <a
            href={skill.url}
            target="_blank"
            rel="noreferrer"
            className={`rounded-sm font-semibold underline decoration-foreground/40 underline-offset-[3px] hover:decoration-foreground ${FOCUS}`}
          >
            {skill.name}
          </a>
        ) : (
          <span className="font-semibold">{skill.name}</span>
        )}{" "}
        <span className="text-muted-foreground">{skill.use}</span>
      </span>
    </li>
  );
}

function Row({ discipline: d }: { discipline: Discipline }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] gap-x-8 border-t border-border py-4">
      <div>
        <h4 className="text-[15px] font-semibold">{d.name}</h4>
        <p className="text-sm text-muted-foreground">{d.does}</p>
        <p className="mt-1.5 text-sm">{d.gives}</p>
        {d.person && (
          <p className="mt-2 inline-flex items-start gap-1.5 rounded-md bg-need-tint px-2 py-1 text-[13px] font-medium">
            <Users className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            {d.person}
          </p>
        )}
      </div>
      <ul aria-label={`Skills for ${d.name}`} className="space-y-1 text-sm">
        {d.skills.map((s) => (
          <Skill key={s.name} skill={s} />
        ))}
      </ul>
    </li>
  );
}

const stageId = (name: string) =>
  `stage-${name.toLowerCase().replace(/[^a-z]+/g, "-")}`;

function StageList({ stages }: { stages: Stage[] }) {
  const root = useRef<HTMLDivElement>(null);
  return (
    <div className="flex gap-8" ref={root}>
      <nav
        aria-label="Stages"
        className="sticky top-0 w-40 shrink-0 self-start"
      >
        {stages.map((s) => (
          <button
            key={s.name}
            type="button"
            onClick={() => {
              const h = root.current?.querySelector<HTMLElement>(
                `#${stageId(s.name)}`,
              );
              h?.scrollIntoView({ block: "start" });
              h?.focus({ preventScroll: true });
            }}
            className={`flex w-full items-baseline justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm font-medium text-muted-foreground hover:bg-quiet hover:text-foreground ${FOCUS}`}
          >
            {s.name}
            <span className="tabular-nums">{s.disciplines.length}</span>
          </button>
        ))}
      </nav>
      <div className="min-w-0 flex-1 space-y-8">
        {stages.map((s) => (
          <section key={s.name} aria-labelledby={stageId(s.name)}>
            <h3
              id={stageId(s.name)}
              tabIndex={-1}
              className="scroll-mt-4 pb-2 text-xl font-bold tracking-[-0.015em] focus:outline-none"
            >
              {s.name}
            </h3>
            <ul>
              {s.disciplines.map((d) => (
                <Row key={d.name} discipline={d} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

export function Disciplines({ onTone }: { onTone: (tone: Tone) => void }) {
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<Show>("all");
  const stages = useMemo(() => find(search, show), [search, show]);
  const found = countOf("all", stages);

  return (
    <Page
      name="Disciplines"
      says={SAYS}
      onTone={onTone}
      detail={<Key />}
      aside={
        <div className="w-64">
          <label htmlFor="discipline-search" className="sr-only">
            Find a discipline or a skill
          </label>
          <input
            id="discipline-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a job or a skill"
            className={`h-9 w-full rounded-md border border-input bg-quiet px-3 text-[15px] text-foreground placeholder:text-muted-foreground ${FOCUS}`}
          />
        </div>
      }
    >
      <div
        role="group"
        aria-label="Show"
        className="mb-6 flex flex-wrap items-center gap-2"
      >
        {SHOWS.map(({ id, label }) => (
          <Button
            key={id}
            size="sm"
            variant={show === id ? "default" : "secondary"}
            aria-pressed={show === id}
            onClick={() => setShow(id)}
          >
            {label}
            <span className="tabular-nums">{countOf(id)}</span>
          </Button>
        ))}
        <p role="status" className="ml-2 text-sm text-muted-foreground">
          {search.trim() && `${found} found`}
        </p>
      </div>
      {stages.length > 0 ? (
        <StageList stages={stages} />
      ) : (
        <p className="text-[15px]">
          Nothing matches &ldquo;{search.trim()}&rdquo;.
        </p>
      )}
    </Page>
  );
}
