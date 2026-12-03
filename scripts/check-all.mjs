#!/usr/bin/env node
// Every check FixIt needs before a push, in one command, with a short summary at the end.
// The pre-push agent (.claude/agents/pre-push-checker.md) runs this in a loop: check, fix
// what failed, check again. You can run it yourself too:
//
//   node scripts/check-all.mjs                   everything
//   node scripts/check-all.mjs --only backend    just some steps (comma-separated names)
//   node scripts/check-all.mjs --json            the summary as JSON (for the agent)
//
// Full output of each step goes to .check-logs/<step>.log (gitignored).
// Exit code 0 when every step passed (warnings don't count), 1 otherwise.

import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOGS = path.join(ROOT, ".check-logs");
const args = process.argv.slice(2);
const asJson = args.includes("--json");
const onlyArg = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const only = onlyArg ? new Set(onlyArg.split(",")) : null;

/** Run a command, saving its output to .check-logs/<name>.log. */
function run(name, cmd, cmdArgs, cwd, { timeoutMs = 10 * 60_000 } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(cmd, cmdArgs, { cwd: path.join(ROOT, cwd), env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" } });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    const finish = (code) => {
      clearTimeout(timer);
      writeFileSync(path.join(LOGS, `${name}.log`), output);
      resolve({ code, output, seconds: Math.round((Date.now() - started) / 1000) });
    };
    child.on("error", (err) => {
      output += `\n${err.message}`;
      finish(127);
    });
    child.on("close", finish);
  });
}

const lastNumber = (text, re) => {
  const all = [...text.matchAll(re)];
  return all.length ? Number(all.at(-1)[1]) : null;
};

// Where the docs quote test counts. If you add another, list it here.
const DOC_COUNTS = [
  { file: "README.md", suite: "backend", re: /(cd backend && npm test\s+# )(\d+)( tests)/ },
  { file: "README.md", suite: "frontend", re: /(cd frontend && npm test\s+# )(\d+)( tests)/ },
  { file: "backend/README.md", suite: "backend", re: /(^|\n)(\d+)( tests\. )/ },
  { file: "frontend/README.md", suite: "frontend", re: /(^|\n)(\d+)( tests in jsdom)/ },
  { file: "README.md", suite: "mcp", re: /(cd mcp && npm test\s+# )(\d+)( tests)/ },
  { file: "mcp/README.md", suite: "mcp", re: /(^|\n)(\d+)( tests, )/ },
];

const STEPS = [
  {
    name: "docker",
    async run() {
      const r = await run("docker", "docker", ["info", "--format", "{{.ServerVersion}}"], ".", { timeoutMs: 20_000 });
      return r.code === 0 ? { ok: true, summary: `Docker ${r.output.trim()} is running` } : { ok: false, summary: "Docker isn't running (start Docker Desktop: open -a Docker)" };
    },
  },
  {
    name: "database",
    needs: ["docker"],
    async run() {
      const r = await run("database", "docker", ["compose", "up", "-d", "--wait", "db"], "backend", { timeoutMs: 120_000 });
      return r.code === 0 ? { ok: true, summary: "PostgreSQL is up" } : { ok: false, summary: "PostgreSQL didn't start: see .check-logs/database.log" };
    },
  },
  {
    name: "contract",
    async run() {
      const r = await run("contract", "npx", ["-y", "@redocly/cli@2.82.0", "lint"], ".");
      const problems = r.output.match(/You have (\d+) (error|warning)/g);
      return r.code === 0
        ? { ok: true, summary: "backend/openapi.yaml is valid" }
        : { ok: false, summary: `Contract lint failed${problems ? ` (${problems.join(", ")})` : ""}: see .check-logs/contract.log` };
    },
  },
  {
    name: "backend",
    needs: ["database"],
    async run() {
      const r = await run("backend", "npm", ["test"], "backend");
      const total = lastNumber(r.output, /ℹ tests (\d+)/g);
      const failed = lastNumber(r.output, /ℹ fail (\d+)/g);
      const ok = r.code === 0 && failed === 0;
      return { ok, count: total, summary: ok ? `${total} tests passed` : `${failed ?? "?"} of ${total ?? "?"} tests failed: see .check-logs/backend.log` };
    },
  },
  {
    name: "frontend",
    async run() {
      const r = await run("frontend", "npx", ["vitest", "run"], "frontend");
      const total = lastNumber(r.output, /Tests\s+.*\((\d+)\)/g);
      const failed = lastNumber(r.output, /Tests\s+(\d+) failed/g) ?? 0;
      const ok = r.code === 0 && failed === 0;
      return { ok, count: total, summary: ok ? `${total} tests passed` : `${failed} of ${total ?? "?"} tests failed: see .check-logs/frontend.log` };
    },
  },
  {
    name: "mcp",
    async run() {
      const r = await run("mcp", "npm", ["test"], "mcp");
      const total = lastNumber(r.output, /ℹ tests (\d+)/g);
      const failed = lastNumber(r.output, /ℹ fail (\d+)/g);
      const ok = r.code === 0 && failed === 0;
      return { ok, count: total, summary: ok ? `${total} tests passed` : `${failed ?? "?"} of ${total ?? "?"} tests failed: see .check-logs/mcp.log` };
    },
  },
  {
    name: "build",
    async run() {
      const r = await run("build", "npm", ["run", "build"], "frontend");
      return r.code === 0 ? { ok: true, summary: "The web app builds" } : { ok: false, summary: "The production build failed: see .check-logs/build.log" };
    },
  },
  {
    name: "docs",
    needs: ["backend", "frontend", "mcp"],
    async run(results) {
      const wrong = [];
      for (const { file, suite, re } of DOC_COUNTS) {
        const text = readFileSync(path.join(ROOT, file), "utf8");
        const m = text.match(re);
        const actual = results[suite]?.count;
        if (!m) wrong.push(`${file}: couldn't find the ${suite} test count`);
        else if (actual != null && Number(m[2]) !== actual) wrong.push(`${file} says ${m[2]} ${suite} tests, there are ${actual}`);
      }
      return wrong.length ? { ok: false, summary: wrong.join("; ") } : { ok: true, summary: "Test counts in the READMEs are right" };
    },
  },
  {
    name: "lockfiles",
    async run() {
      const r = await run("lockfiles", "git", ["status", "--porcelain", "--", "backend/package-lock.json", "frontend/package-lock.json", "mcp/package-lock.json"], ".");
      const changed = r.output.split("\n").filter((l) => l.trim()).map((l) => l.slice(3));
      // A warning, not a failure: npm on this machine rewrites "peer" flags, which is fine to commit.
      return changed.length ? { ok: true, warning: true, summary: `Changed, not committed yet: ${changed.join(", ")}` } : { ok: true, summary: "No uncommitted lockfile changes" };
    },
  },
];

mkdirSync(LOGS, { recursive: true });
const results = {};
for (const step of STEPS) {
  if (only && !only.has(step.name)) continue;
  const blocked = (step.needs ?? []).find((n) => results[n] && !results[n].ok);
  if (blocked) {
    results[step.name] = { ok: false, skipped: true, summary: `Skipped: needs "${blocked}" to pass first` };
  } else {
    if (!asJson && process.stdout.isTTY) process.stdout.write(`… ${step.name}`);
    results[step.name] = await step.run(results);
  }
  if (!asJson) {
    const r = results[step.name];
    const mark = r.skipped ? "–" : !r.ok ? "✗" : r.warning ? "!" : "✓";
    if (process.stdout.isTTY) process.stdout.write("\r\x1b[2K"); // replace the "… step" line
    console.log(`${mark} ${step.name.padEnd(10)} ${r.summary}`);
  }
}

const passed = Object.values(results).every((r) => r.ok);
if (asJson) console.log(JSON.stringify({ passed, results }, null, 2));
else console.log(passed ? "\nAll checks passed." : "\nSome checks failed. Full output: .check-logs/");
process.exit(passed ? 0 : 1);
