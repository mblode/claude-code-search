import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const workflowsDir = join(import.meta.dirname, "..", ".github", "workflows");
const USES = /^\s*(?:-\s+)?uses:\s+(?<ref>.+)$/;
const PINNED = /^[\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d/;

describe("workflows", () => {
  // The release job holds id-token: write, so a moved tag could publish to npm.
  it("pins every action to a full commit SHA with its version tag", async () => {
    const refs: string[] = [];
    for (const file of await readdir(workflowsDir)) {
      const text = await readFile(join(workflowsDir, file), "utf-8");
      for (const line of text.split("\n")) {
        const ref = USES.exec(line)?.groups?.ref;
        if (ref) {
          refs.push(ref);
        }
      }
    }

    expect(refs.length).toBeGreaterThan(0);
    expect(refs.filter((ref) => !PINNED.test(ref))).toEqual([]);
  });

  it("matches the Changesets action and inputs to the locked CLI", async () => {
    const text = await readFile(join(workflowsDir, "npm-publish.yml"), "utf-8");
    const lockPath = join(import.meta.dirname, "..", "package-lock.json");
    const lock = JSON.parse(await readFile(lockPath, "utf-8"));
    const cli = lock.packages["node_modules/@changesets/cli"];
    expect(cli.version).toMatch(/^3\./);
    expect(text).toMatch(/changesets\/action@[a-f0-9]{40} # v2\./);
    expect(text).toMatch(/^\s+publish-script: npm run release$/m);
    expect(text).toMatch(/^\s+version-script: npm run changeset:version$/m);
    expect(text).not.toMatch(/^\s+(?:publish|version):/m);
  });

  it("runs the changeset check as its own job, apart from tests", async () => {
    const text = await readFile(join(workflowsDir, "ci.yml"), "utf-8");
    const jobs = new Map<string, string>();
    for (const part of text.split(/^ {2}(?=[\w-]+:\n)/m).slice(1)) {
      jobs.set(part.slice(0, part.indexOf(":")), part);
    }

    expect([...jobs.keys()]).toEqual(
      expect.arrayContaining(["changeset", "build", "packed-cli"])
    );
    expect(jobs.get("changeset")).toContain(
      "changeset status --since origin/main"
    );
    expect(jobs.get("build")).not.toContain("changeset status");
    expect(jobs.get("build")).toContain("npm test");
  });
});
