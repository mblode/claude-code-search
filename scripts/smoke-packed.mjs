import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = join(import.meta.dirname, "..");
const work = mkdtempSync(join(tmpdir(), "ccs-pack-"));
const home = join(work, "home");
const install = join(work, "install");
mkdirSync(install, { recursive: true });

execFileSync("npm", ["pack", "--pack-destination", work], {
  cwd: root,
  stdio: "inherit",
});
const tarball = readdirSync(work).find((f) => f.endsWith(".tgz"));
writeFileSync(join(install, "package.json"), "{}");
execFileSync("npm", ["install", "--ignore-scripts", join(work, tarball)], {
  cwd: install,
  stdio: "inherit",
});

const cursorDir = join(home, ".config", "Cursor", "User", "globalStorage");
mkdirSync(cursorDir, { recursive: true });
const db = new DatabaseSync(join(cursorDir, "state.vscdb"));
db.exec(`
  CREATE TABLE composerHeaders (composerId TEXT PRIMARY KEY, workspaceId TEXT, isSubagent INTEGER, value TEXT);
  CREATE TABLE cursorDiskKV (key TEXT PRIMARY KEY, value TEXT);
`);
db.prepare("INSERT INTO composerHeaders VALUES (?, ?, ?, ?)").run(
  "c1",
  "ws1",
  0,
  JSON.stringify({
    createdAt: 1_700_000_000_000,
    workspaceIdentifier: { uri: { fsPath: "/work/demo" } },
  })
);
db.prepare("INSERT INTO cursorDiskKV VALUES (?, ?)").run(
  "bubbleId:c1:b1",
  JSON.stringify({
    createdAt: 1_700_000_000_100,
    text: "cursor packed prompt",
    type: 1,
  })
);
db.close();

const claudeDir = join(home, ".claude", "projects", "-work-demo");
mkdirSync(claudeDir, { recursive: true });
writeFileSync(
  join(claudeDir, "s.jsonl"),
  `${JSON.stringify({
    cwd: "/work/demo",
    message: { content: "claude packed prompt", role: "user" },
    sessionId: "s",
    timestamp: "2026-12-01T00:00:00Z",
    type: "user",
    uuid: "u1",
  })}\n`
);

const env = { ...process.env, CI: "1", HOME: home, NO_COLOR: "1" };
const bin = join(install, "node_modules", ".bin", "ccs");
const run = (...args) =>
  JSON.parse(execFileSync(bin, args, { encoding: "utf-8", env }));

const cursor = run("--list", "--json", "--source", "cursor");
const claude = run("--list", "--json", "--source", "claude");
const failures = [];
if (!cursor.some((m) => m.content === "cursor packed prompt")) {
  failures.push("cursor prompt missing from packed CLI output");
}
if (!claude.some((m) => m.content === "claude packed prompt")) {
  failures.push("claude prompt missing from packed CLI output");
}
if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("packed CLI smoke ok (cursor + claude)");
