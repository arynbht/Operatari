import { join } from "node:path";

const ROLES = ["builder", "reviewer"] as const;

const rolePath = (repo: string, name: string) =>
  join(repo, ".claude", "agents", name);

/** The role file a run reads: today's name, else one from before a rename (`readRoleFile`). */
async function roleFile(
  fs: { exists(path: string): Promise<boolean> },
  repo: string,
  role: string,
): Promise<string | undefined> {
  for (const name of [
    `operatari-${role}.md`,
    `rachetari-${role}.md`,
    `${role}.md`,
  ])
    if (await fs.exists(rolePath(repo, name))) return name;
  return undefined;
}

/** Roles with neither the current file nor an old one: their agent cannot start. */
export async function missingRoles(
  fs: { exists(path: string): Promise<boolean> },
  repo: string,
): Promise<string[]> {
  const out: string[] = [];
  for (const role of ROLES)
    if (!(await roleFile(fs, repo, role))) out.push(role);
  return out;
}

/**
 * One line per runner role whose current file, `.claude/agents/operatari-<role>.md`, is
 * missing: the old name `readRoleFile` falls back to, or no file at all (trials F35, F40).
 */
export async function roleFileProblems(
  fs: { exists(path: string): Promise<boolean> },
  repo: string,
): Promise<string[]> {
  const out: string[] = [];
  for (const role of ROLES) {
    const name = await roleFile(fs, repo, role);
    if (name === `operatari-${role}.md`) continue;
    const found = name
      ? `uses the old .claude/agents/${name}, which may be out of date`
      : "no role file, so its agent cannot start";
    out.push(
      `${role}: ${found}; copy ~/.claude/skills/setup/templates/agents/${role}.md to .claude/agents/operatari-${role}.md and commit it`,
    );
  }
  return out;
}
