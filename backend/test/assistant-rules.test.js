// The report check with the AI model turned off: the built-in rules answer alone
// (decision record 0005). The agent loop itself is tested in assistant-agent.test.js.

import { test, before } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "./helpers.js";

const ctx = startServer(); // no assistantModel: rules only

let landlord;
let tenant;
let neighbour;
let property;
let otherProperty;

before(async () => {
  landlord = await ctx.signUp("landlord");
  tenant = await ctx.signUp("tenant");
  neighbour = await ctx.signUp("tenant");
  property = (await ctx.api("POST", "/properties", { token: landlord.token, body: { address: "Check street 1, Barcelona" } })).body;
  otherProperty = (await ctx.api("POST", "/properties", { token: landlord.token, body: { address: "Check street 2, Barcelona" } })).body;
  for (const who of [tenant, neighbour]) await ctx.api("POST", "/properties/join", { token: who.token, body: { code: property.joinCode } });
});

const check = (body, who = tenant) =>
  ctx.api("POST", "/assistant/report-check", {
    token: who.token,
    body: { propertyId: property.id, category: "plumbing", urgency: "low", ...body },
  });

const report = (body, who = tenant) =>
  ctx.api("POST", "/issues", { token: who.token, body: { propertyId: property.id, category: "plumbing", urgency: "normal", ...body } });

test("a leak marked Low gets an 'Urgent?' suggestion, and nothing is stored", async () => {
  const res = await check({ title: "Water coming through the ceiling", description: "Water is pouring through the bathroom ceiling since this morning." });
  assert.equal(res.status, 200);
  assert.equal(res.body.checkedBy, "rules");
  assert.deepEqual(
    res.body.suggestions.map((s) => [s.kind, s.urgency, s.issue]),
    [["urgency", "urgent", null]],
  );
  assert.match(res.body.suggestions[0].message, /water leaking/);
  assert.deepEqual(res.body.steps.map((s) => s.action), ["check_danger_signs", "find_my_open_issues"]);

  const mine = await ctx.api("GET", "/issues", { token: tenant.token });
  assert.equal(mine.body.items.length, 0, "a check never creates an issue");
});

test("a smell of gas gets safety advice first, even when it's already Urgent", async () => {
  const res = await check({ title: "Smell of gas in the kitchen", description: "There's a strong gas smell near the cooker.", category: "other", urgency: "urgent" });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.suggestions.map((s) => s.kind), ["safety"], "already urgent: no urgency suggestion");
  assert.match(res.body.suggestions[0].message, /112/);
});

test("an everyday problem gets no suggestions", async () => {
  const res = await check({ title: "Wardrobe hinge is loose", description: "The left wardrobe door hangs a bit low since the hinge came loose.", category: "other" });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.suggestions, []);
});

test("a report like one of your own open issues is pointed out as a likely duplicate", async () => {
  const first = await report({ title: "Kitchen tap dripping", description: "The kitchen sink tap keeps dripping even when closed." });
  assert.equal(first.status, 201);

  const res = await check({ title: "Kitchen tap still dripping", description: "The kitchen sink tap is still dripping when it's closed.", urgency: "normal" });
  assert.equal(res.status, 200);
  const duplicate = res.body.suggestions.find((s) => s.kind === "duplicate");
  assert.ok(duplicate, JSON.stringify(res.body));
  assert.equal(duplicate.issue.id, first.body.id);
  assert.equal(duplicate.issue.status, "open");
  assert.match(duplicate.message, new RegExp(`#${first.body.id}`));
});

test("closed issues and other tenants' issues are never suggested as duplicates", async () => {
  // The neighbour's report: same home, same words. The tenant must never be shown it.
  await report({ title: "Bathroom mirror cracked", description: "The bathroom mirror above the sink has a long crack.", category: "structural" }, neighbour);
  // The tenant's own, but withdrawn.
  const own = await report({ title: "Hallway light flickers", description: "The hallway ceiling light flickers all evening.", category: "electrical" });
  await ctx.api("PATCH", `/issues/${own.body.id}/status`, { token: tenant.token, body: { status: "closed" } });

  for (const body of [
    { title: "Bathroom mirror cracked", description: "The bathroom mirror above the sink has a long crack.", category: "structural" },
    { title: "Hallway light flickers", description: "The hallway ceiling light flickers all evening.", category: "electrical" },
  ]) {
    const res = await check(body);
    assert.equal(res.status, 200);
    assert.equal(res.body.suggestions.find((s) => s.kind === "duplicate"), undefined, body.title);
  }
});

test("only tenants, only for their own homes, with the usual validation", async () => {
  const body = { title: "Tap dripping", description: "The kitchen tap drips all day long." };

  const asLandlord = await check(body, landlord);
  assert.equal(asLandlord.status, 403);

  const notMyHome = await check({ ...body, propertyId: otherProperty.id });
  assert.equal(notMyHome.status, 404);

  const tooShort = await check({ ...body, description: "drips" });
  assert.equal(tooShort.status, 400);
  assert.deepEqual(tooShort.body.errors.map((e) => e.field), ["description"]);

  const signedOut = await ctx.api("POST", "/assistant/report-check", { body: { propertyId: property.id, category: "plumbing", ...body } });
  assert.equal(signedOut.status, 401);
});

test("danger signs are recognised in Spanish and French, with or without accents", async () => {
  const cases = [
    [{ title: "Huele a gas en la cocina", description: "Hay un olor fuerte a gas cerca de los fogones." }, ["gas"]],
    [{ title: "Odeur de gaz dans la cuisine", description: "Ça sent le gaz près de la cuisinière depuis ce matin." }, ["gas"]],
    [{ title: "Sin calefaccion", description: "La caldera no funciona y no hay agua caliente desde ayer." }, ["heat"]],
    [{ title: "Fuite d'eau au plafond", description: "L'eau coule du plafond de la salle de bains." }, ["water"]],
    [{ title: "Cables pelados en el pasillo", description: "Hay cables pelados que salen de la pared del pasillo." }, ["electric"]],
    [{ title: "La serrure est cassée", description: "La porte d'entrée ne ferme plus depuis hier soir." }, ["lock"]],
  ];
  for (const [body, signs] of cases) {
    const res = await check({ ...body, category: "other" });
    assert.equal(res.status, 200, body.title);
    const urgency = res.body.suggestions.find((s) => s.kind === "urgency");
    assert.ok(urgency, body.title);
    assert.deepEqual(urgency.signs, signs, body.title);
    assert.deepEqual(res.body.steps[0].signs, signs, body.title);
  }
});

test("safety advice names its danger signs, so the app can show it in the tenant's language", async () => {
  const res = await check({ title: "Olor a gas y chispas", description: "Huele a gas y salen chispas del enchufe de la cocina.", category: "other", urgency: "urgent" });
  const safety = res.body.suggestions.find((s) => s.kind === "safety");
  assert.deepEqual(safety.signs, ["gas", "fire"]);
  assert.match(safety.message, /112/);
});

test("an everyday problem in Spanish or French gets no suggestions", async () => {
  for (const body of [
    { title: "La bisagra del armario", description: "La puerta del armario cuelga un poco porque la bisagra está suelta." },
    { title: "Poignée de placard", description: "La poignée du placard de la cuisine est un peu desserrée." },
  ]) {
    const res = await check({ ...body, category: "other" });
    assert.deepEqual(res.body.suggestions, [], body.title);
  }
});

test("a repeat report in Spanish is spotted, with the counts for 'how was this checked?'", async () => {
  const first = await report({ title: "Grifo de la cocina gotea", description: "El grifo del fregadero de la cocina gotea aunque esté cerrado." });
  const res = await check({ title: "El grifo de la cocina sigue goteando", description: "El grifo del fregadero sigue goteando cuando está cerrado.", urgency: "normal" });
  const duplicate = res.body.suggestions.find((s) => s.kind === "duplicate");
  assert.equal(duplicate?.issue.id, first.body.id, JSON.stringify(res.body));
  const step = res.body.steps.find((s) => s.action === "find_my_open_issues");
  assert.ok(step.openIssues >= 1);
  assert.ok(step.similar >= 1);
});
