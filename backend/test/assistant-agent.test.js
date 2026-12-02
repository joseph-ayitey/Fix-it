// The report check's agent loop (decision record 0005), with a scripted fake model
// instead of Ollama: fast, the same every run, and no AI needed to run the tests.

import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "./helpers.js";

/** A fake model that replays `script`, one reply per chat turn, and records every request. */
const model = {
  script: [],
  calls: [],
  async chat(request) {
    this.calls.push(request);
    const next = this.script.shift();
    if (!next) throw new Error("fake model: no more scripted replies");
    return typeof next === "function" ? next(request) : next;
  },
};
const askTools = (...names) => ({ role: "assistant", content: "", tool_calls: names.map((name) => ({ function: { name, arguments: {} } })) });
const done = { role: "assistant", content: "I have what I need." };
const verdict = (fields) => ({
  role: "assistant",
  content: JSON.stringify({ suggestUrgent: false, urgencyReason: "", duplicateIssueId: 0, duplicateReason: "", ...fields }),
});

const ctx = startServer({ assistantModel: model, assistantTimeoutMs: 400 });

let landlord;
let tenant;
let neighbour;
let property;

before(async () => {
  landlord = await ctx.signUp("landlord");
  tenant = await ctx.signUp("tenant");
  neighbour = await ctx.signUp("tenant");
  property = (await ctx.api("POST", "/properties", { token: landlord.token, body: { address: "Agent street 1, Barcelona" } })).body;
  for (const who of [tenant, neighbour]) await ctx.api("POST", "/properties/join", { token: who.token, body: { code: property.joinCode } });
});

beforeEach(() => {
  model.script = [];
  model.calls = [];
});

const check = (body) =>
  ctx.api("POST", "/assistant/report-check", {
    token: tenant.token,
    body: { propertyId: property.id, category: "electrical", urgency: "low", ...body },
  });

const report = (body, who = tenant) =>
  ctx.api("POST", "/issues", { token: who.token, body: { propertyId: property.id, category: "electrical", urgency: "normal", ...body } });

// Words the rules don't recognise, so anything "urgent" here comes from the model.
const WET_LIGHT = { title: "Wet light fitting in the bathroom", description: "The bathroom ceiling around the light fitting is wet and the bulb went out." };

test("the loop: the model asks for tools, gets their results, then gives a verdict", async () => {
  model.script = [askTools("check_danger_signs", "find_my_open_issues"), done, verdict({ suggestUrgent: true, urgencyReason: "Water near a light fitting can reach the wiring" })];

  const res = await check(WET_LIGHT);
  assert.equal(res.status, 200);
  assert.equal(res.body.checkedBy, "ai");
  assert.deepEqual(res.body.suggestions.map((s) => [s.kind, s.urgency]), [["urgency", "urgent"]]);
  assert.match(res.body.suggestions[0].message, /^Water near a light fitting can reach the wiring\. Urgent issues/);
  assert.deepEqual(res.body.steps.map((s) => s.action), ["check_danger_signs", "find_my_open_issues", "verdict"]);

  // Turn 1 offered both tools; turn 2 carried both results back; the verdict turn asked for JSON, offering no tools.
  assert.equal(model.calls.length, 3);
  assert.deepEqual(model.calls[0].tools.map((t) => t.function.name), ["check_danger_signs", "find_my_open_issues"]);
  const toolResults = model.calls[1].messages.filter((m) => m.role === "tool");
  assert.deepEqual(toolResults.map((m) => m.tool_name), ["check_danger_signs", "find_my_open_issues"]);
  assert.equal(JSON.parse(toolResults[0].content).urgencyChosenByTenant, "low");
  assert.equal(model.calls[2].tools, undefined);
  assert.equal(model.calls[2].format.type, "object");
});

test("a duplicate must be one of your own open issues: any other id from the model is ignored", async () => {
  const mine = await report({ title: "Socket in the kitchen sparks", description: "The socket next to the fridge makes a crackling noise." });
  const theirs = await report({ title: "Socket in the kitchen", description: "Kitchen socket crackles when used." }, neighbour);

  model.script = [askTools("find_my_open_issues"), done, verdict({ duplicateIssueId: theirs.body.id, duplicateReason: "Same socket." })];
  const ignored = await check({ title: "Kitchen socket crackles", description: "The kitchen socket by the fridge crackles." });
  assert.equal(ignored.body.suggestions.find((s) => s.kind === "duplicate"), undefined, "never another tenant's issue");

  model.script = [askTools("find_my_open_issues"), done, verdict({ duplicateIssueId: mine.body.id, duplicateReason: "Both are about the socket by the fridge" })];
  const res = await check({ title: "Kitchen socket crackles", description: "The kitchen socket by the fridge crackles." });
  const duplicate = res.body.suggestions.find((s) => s.kind === "duplicate");
  assert.equal(duplicate.issue.id, mine.body.id);
  assert.match(duplicate.message, /Both are about the socket by the fridge\.$/);
  // The tool showed the model the tenant's own open issues only.
  const listed = JSON.parse(model.calls[1].messages.find((m) => m.role === "tool").content).openIssues.map((i) => i.id);
  assert.ok(listed.includes(mine.body.id));
  assert.ok(!listed.includes(theirs.body.id));
});

test("a duplicate only counts if the model actually looked up the open issues", async () => {
  const mine = await report({ title: "Doorbell broken", description: "The doorbell doesn't ring at all." });
  model.script = [done, verdict({ duplicateIssueId: mine.body.id })];
  const res = await check({ title: "Doorbell broken", description: "The doorbell doesn't ring at all." });
  assert.equal(res.body.checkedBy, "ai");
  assert.equal(res.body.suggestions.find((s) => s.kind === "duplicate"), undefined);
});

test("the model can't overrule the rules on danger: safety advice and Urgent stay", async () => {
  model.script = [askTools("check_danger_signs"), done, verdict({ suggestUrgent: false })];
  const res = await check({ title: "Smell of gas", description: "Strong smell of gas near the boiler cupboard.", category: "heating" });
  assert.equal(res.body.checkedBy, "ai");
  assert.deepEqual(res.body.suggestions.map((s) => s.kind), ["safety", "urgency"]);
});

test("a model that never stops calling tools is cut off after 4 rounds, then must give its verdict", async () => {
  model.script = [...Array.from({ length: 4 }, () => askTools("check_danger_signs")), verdict({})];
  const res = await check(WET_LIGHT);
  assert.equal(res.status, 200);
  assert.equal(res.body.checkedBy, "ai");
  assert.equal(model.calls.length, 5);
  assert.deepEqual(res.body.steps.map((s) => s.action), ["check_danger_signs", "verdict"], "a tool used twice is listed once");
});

test("when the model fails, answers nonsense or is too slow, the rules answer instead", async () => {
  const failing = [
    [() => Promise.reject(new Error("model crashed")), /wasn't available/],
    [{ role: "assistant", content: "not JSON at all" }, /wasn't available/],
    [({ signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))), /took longer than/],
  ];
  for (const [reply, why] of failing) {
    model.script = typeof reply === "function" ? [reply] : [done, reply];
    const res = await check({ title: "Water coming through the ceiling", description: "Water is pouring through the kitchen ceiling." });
    assert.equal(res.status, 200);
    assert.equal(res.body.checkedBy, "rules");
    assert.deepEqual(res.body.suggestions.map((s) => s.kind), ["urgency"]);
    const last = res.body.steps.at(-1);
    assert.equal(last.action, "ai_unavailable");
    assert.match(last.summary, why);
  }
});
