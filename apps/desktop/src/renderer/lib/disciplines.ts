import list from "../../../../../skills/disciplines.json";

// The jobs of a one-person software company, by stage, with the best skills found for
// each. The list is skills/disciplines.json, the same for every repo.

/** yours: in skills/. built-in: comes with Operatari or Claude Code. */
export type SkillState = "yours" | "built-in" | "to-add" | "to-write";

export interface DisciplineSkill {
  name: string;
  use: string;
  state: SkillState;
  /** Where a skill that isn't ours lives. */
  url?: string;
  /** Its folder in skills/, when it's ours. */
  library?: string;
}

export interface Discipline {
  name: string;
  does: string;
  gives: string;
  /** Who else this needs, when one person shouldn't do it alone. */
  person?: string;
  skills: DisciplineSkill[];
}

export interface Stage {
  name: string;
  disciplines: Discipline[];
}

export const STAGES = list.stages as Stage[];

/** Which disciplines to list: all, or the ones that need something you lack. */
export type Show = "all" | "person" | "to-write";

const SHOWS: Record<Show, (d: Discipline) => boolean> = {
  all: () => true,
  person: (d) => d.person !== undefined,
  "to-write": (d) => d.skills.some((s) => s.state === "to-write"),
};

export const countOf = (show: Show, stages = STAGES): number =>
  stages.reduce((n, s) => n + s.disciplines.filter(SHOWS[show]).length, 0);

/** The stages with only what matches every word of the search; empty stages are left out. */
export function find(search: string, show: Show, stages = STAGES): Stage[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const text = (d: Discipline) =>
    [
      d.name,
      d.does,
      d.gives,
      d.person ?? "",
      ...d.skills.flatMap((s) => [s.name, s.use]),
    ]
      .join(" ")
      .toLowerCase();
  return stages
    .map((s) => ({
      ...s,
      disciplines: s.disciplines.filter(
        (d) => SHOWS[show](d) && words.every((w) => text(d).includes(w)),
      ),
    }))
    .filter((s) => s.disciplines.length > 0);
}
