import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";

function fixture(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), "quota-clock-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env, PATH: cwd + ":" + process.env.PATH };
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const run = (name: string, ...args: string[]) =>
    spawnSync("sh", ["scripts/" + name + ".sh", ...args], { cwd, env, encoding: "utf8" });
  mkdirSync(join(cwd, "scripts"));
  for (const name of ["install", "update"]) {
    const path = "scripts/" + name + ".sh";
    copyFileSync(path, join(cwd, path));
  }
  git("init", "-q");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("add", "scripts");
  git("commit", "-qm", "initial");
  git("remote", "add", "origin", cwd);
  writeFileSync(join(cwd, ".gitignore"), "calls\npnpm\n.gitignore\n");
  writeFileSync(join(cwd, "pnpm"), '#!/bin/sh\necho "$@" >>calls\nexit "${FAIL:-0}"\n', { mode: 0o755 });
  return { cwd, env, git, run, calls: () => readFileSync(join(cwd, "calls"), "utf8") };
}

const expected = "install --frozen-lockfile --ignore-scripts\ndev\n";

test("install starts the widget only after a frozen install", (t) => {
  const f = fixture(t);
  assert.equal(f.run("install").status, 0);
  assert.equal(f.calls(), expected);
  Object.assign(f.env, { FAIL: "2" });
  assert.equal(f.run("install").status, 2);
  assert.equal(f.calls(), expected + expected.split("\n")[0] + "\n");
});

test("update installs only the requested release and preserves local edits", (t) => {
  const f = fixture(t);
  const target = f.git("rev-parse", "HEAD");
  f.git("tag", "v0.1.0");
  f.git("commit", "--allow-empty", "-qm", "next");
  const start = f.git("rev-parse", "HEAD");
  for (const tag of ["main", "v9.9.9", ""]) {
    assert.notEqual(f.run("update", tag).status, 0);
    assert.equal(f.git("rev-parse", "HEAD"), start);
  }
  assert.equal(f.run("update", "v0.1.0").status, 0);
  assert.equal(f.git("rev-parse", "HEAD"), target);
  writeFileSync(join(f.cwd, "scripts/install.sh"), "local changes");
  assert.notEqual(f.run("update", "v0.1.0").status, 0);
  assert.equal(f.calls(), expected);
});

test("release tags match the package version", () => {
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  const check = (tag: string) => spawnSync("sh", ["scripts/check-release.sh", tag]).status;
  assert.equal(check("v" + version), 0);
  assert.equal(check("v" + version + ".1"), 1);
});
