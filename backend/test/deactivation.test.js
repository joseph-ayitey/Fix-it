// Deactivating your account (roadmap phase 6, decision record 0012): instant, final,
// personal details erased, history kept under "Former …", and nobody left stranded.

import { test, before } from "node:test";
import assert from "node:assert/strict";
import { startServer, TINY_PNG } from "./helpers.js";

const ctx = startServer();

const plan = (who) => ctx.api("GET", "/auth/me/deactivation", { token: who.token });
const deactivate = (who, currentPassword = "password123") =>
  ctx.api("POST", "/auth/me/deactivate", { token: who.token, body: { currentPassword } });

/** A landlord with one home, a tenant living there, and an issue the tenant reported. */
async function home() {
  const landlord = await ctx.signUp("landlord");
  const tenant = await ctx.signUp("tenant");
  const property = (await ctx.api("POST", "/properties", { token: landlord.token, body: { address: `Leaving street ${Math.random()}, Barcelona` } })).body;
  await ctx.api("POST", "/properties/join", { token: tenant.token, body: { code: property.joinCode } });
  const report = async (title) =>
    (
      await ctx.api("POST", "/issues", {
        token: tenant.token,
        body: { propertyId: property.id, title, description: `${title}, please have a look.`, category: "plumbing" },
      })
    ).body;
  return { landlord, tenant, property, report };
}

/** The worker accepts a job offer for `issue`. */
async function hire(landlord, worker, issue) {
  await ctx.api("POST", "/offers", { token: landlord.token, body: { issueId: issue.id, workerId: worker.user.id } });
  const offer = (await ctx.api("GET", "/offers", { token: worker.token })).body.items.find((o) => o.issue.id === issue.id);
  const accepted = await ctx.api("POST", `/offers/${offer.id}/accept`, { token: worker.token });
  assert.equal(accepted.status, 200);
}

let tenantHome;

before(async () => {
  tenantHome = await home();
});

test("the wrong password changes nothing", async () => {
  const someone = await ctx.signUp("tenant");
  const res = await deactivate(someone, "not-my-password");
  assert.equal(res.status, 400);
  assert.equal(res.body.errors[0].field, "currentPassword");
  assert.equal((await ctx.api("GET", "/auth/me", { token: someone.token })).status, 200);
});

test("instant: signed out everywhere, can't sign in again, and the email is free for a new account", async () => {
  const someone = await ctx.signUp("tenant");
  const { email } = someone.user;
  const otherDevice = (await ctx.api("POST", "/auth/login", { body: { email, password: "password123" } })).body.token;

  assert.equal((await deactivate(someone)).status, 204);
  assert.equal((await ctx.api("GET", "/auth/me", { token: someone.token })).status, 401);
  assert.equal((await ctx.api("GET", "/auth/me", { token: otherDevice })).status, 401, "every sign-in stops working");
  assert.equal((await ctx.api("POST", "/auth/login", { body: { email, password: "password123" } })).status, 401);

  const again = await ctx.api("POST", "/auth/register", { body: { email, name: "Brand New", password: "password123", role: "tenant" } });
  assert.equal(again.status, 201);
  assert.notEqual(again.body.user.id, someone.user.id, "a new account, not the old one back");
});

test("a tenant: what will happen is explained first", async () => {
  const { tenant, report } = await home();
  await report("Leaking tap");
  const res = await plan(tenant);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { role: "tenant", canDeactivate: true, blockers: [], effects: { homes: 1, activeIssues: 1 } });
});

test("a tenant: details erased, history kept as 'Former tenant', issues stay with the landlord, home freed", async () => {
  const { landlord, tenant, property, report } = tenantHome;
  await ctx.api("PATCH", "/auth/me", { token: tenant.token, body: { phone: "+34 600 111 222", accessNotes: "Key under the mat", visitTimes: "Mornings" } });
  await ctx.upload("/auth/me/photo", { token: tenant.token, method: "PUT", field: "photo", files: [{ name: "me.png", data: TINY_PNG }] });
  const photoUrl = (await ctx.api("GET", "/auth/me", { token: tenant.token })).body.user.photoUrl;
  const issue = await report("Boiler makes a noise");
  await ctx.api("POST", `/issues/${issue.id}/comments`, { token: tenant.token, body: { body: "It's getting louder." } });

  assert.equal((await deactivate(tenant)).status, 204);

  // The landlord still has the issue, with the history under the anonymous name.
  const seen = (await ctx.api("GET", `/issues/${issue.id}`, { token: landlord.token })).body;
  assert.equal(seen.status, "open");
  assert.equal(seen.reporter.name, "Former tenant");
  assert.ok(seen.events.some((e) => e.type === "comment" && e.body === "It's getting louder." && e.actor.name === "Former tenant"));
  assert.equal(seen.events.at(-1).type, "account_deactivated");
  const person = seen.people.find((p) => p.role === "tenant");
  assert.equal(person.phone, null);
  assert.equal(person.accessNotes, null);
  assert.equal(person.photoUrl, null);
  assert.equal((await ctx.raw(photoUrl, { token: landlord.token })).status, 404, "the photo is deleted");

  // The home no longer lists them.
  const p = (await ctx.api("GET", `/properties/${property.id}`, { token: landlord.token })).body;
  assert.equal(p.tenants.length, 0);
});

test("a departed tenant's fixed issue can be closed by the landlord alone", async () => {
  const { landlord, tenant, report } = await home();
  const issue = await report("Shower drain blocked");
  await ctx.api("PATCH", `/issues/${issue.id}/status`, { token: landlord.token, body: { status: "resolved" } });
  await deactivate(tenant);

  const seen = (await ctx.api("GET", `/issues/${issue.id}`, { token: landlord.token })).body;
  assert.ok(seen.allowedTransitions.some((t) => t.to === "closed"), JSON.stringify(seen.allowedTransitions));
  const closed = await ctx.api("PATCH", `/issues/${issue.id}/status`, { token: landlord.token, body: { status: "closed" } });
  assert.equal(closed.status, 200);
  assert.equal(closed.body.status, "closed");
});

test("a worker: active jobs go back to the landlord, offers are cancelled, and they leave the team and the directory", async () => {
  const { landlord, report } = await home();
  const worker = await ctx.signUp("worker");
  const job = await report("Kitchen pipe leaks");
  const offered = await report("Bathroom tap drips");
  await hire(landlord, worker, job);
  await ctx.api("POST", "/offers", { token: landlord.token, body: { issueId: offered.id, workerId: worker.user.id } });

  assert.deepEqual((await plan(worker)).body.effects, { activeJobs: 1, pendingOffers: 1, landlords: 1 });
  assert.equal((await deactivate(worker)).status, 204);

  const j = (await ctx.api("GET", `/issues/${job.id}`, { token: landlord.token })).body;
  assert.equal(j.assignee, null, "back with the landlord to reassign");
  const last = j.events.at(-1);
  assert.equal(last.type, "account_deactivated");
  assert.equal(last.actor.name, "Former worker");

  const o = (await ctx.api("GET", `/issues/${offered.id}`, { token: landlord.token })).body;
  assert.ok(o.offers.every((x) => x.status !== "pending"), "the pending offer is cancelled");

  const team = (await ctx.api("GET", "/team/workers", { token: landlord.token })).body;
  assert.ok(!team.items.some((w) => w.id === worker.user.id));
  const directory = (await ctx.api("GET", "/team/directory?trade=plumber", { token: landlord.token })).body;
  assert.ok(!directory.items.some((w) => w.id === worker.user.id));

  const again = await ctx.api("POST", "/offers", { token: landlord.token, body: { issueId: offered.id, workerId: worker.user.id } });
  assert.equal(again.status, 400, "no new offers to a deactivated worker");
});

test("tenants see a departed worker as 'Former worker', not shortened", async () => {
  const { landlord, tenant, report } = await home();
  const worker = await ctx.signUp("worker");
  const job = await report("Radiator cold");
  await hire(landlord, worker, job);
  await ctx.api("PATCH", `/issues/${job.id}/status`, { token: worker.token, body: { status: "resolved" } });
  await deactivate(worker);

  const seen = (await ctx.api("GET", `/issues/${job.id}`, { token: tenant.token })).body;
  assert.equal(seen.assignee.name, "Former worker", "a resolved job keeps its worker in the history");
});

test("a landlord can't go while homes have tenants or unfinished issues; the plan lists them", async () => {
  const { landlord, tenant, property, report } = await home();
  const issue = await report("Window won't close");
  const empty = (await ctx.api("POST", "/properties", { token: landlord.token, body: { address: "Empty street 9, Barcelona" } })).body;

  const before = (await plan(landlord)).body;
  assert.equal(before.canDeactivate, false);
  assert.deepEqual(before.blockers.map((b) => [b.propertyId, b.tenants, b.openIssues]), [[property.id, 1, 1]]);
  assert.equal((await deactivate(landlord)).status, 409);
  assert.equal((await ctx.api("GET", "/auth/me", { token: landlord.token })).status, 200, "nothing happened");

  // Sort it out: close the issue, end the tenancy.
  await ctx.api("PATCH", `/issues/${issue.id}/status`, { token: tenant.token, body: { status: "closed" } });
  await ctx.api("DELETE", `/properties/${property.id}/tenants/${tenant.user.id}`, { token: landlord.token });
  assert.equal((await plan(landlord)).body.canDeactivate, true);
  assert.equal((await deactivate(landlord)).status, 204);

  // The tenant keeps their (closed) issue, with the landlord now "Former landlord".
  const seen = await ctx.api("GET", `/issues/${issue.id}`, { token: tenant.token });
  assert.equal(seen.status, 200);
  assert.equal(seen.body.people.find((p) => p.role === "landlord").name, "Former landlord");

  // Nobody can join the departed landlord's homes any more.
  for (const code of [property.joinCode, empty.joinCode]) {
    const join = await ctx.api("POST", "/properties/join", { token: (await ctx.signUp("tenant")).token, body: { code } });
    assert.equal(join.status, 404);
  }
});

test("nobody can call themselves 'Former tenant' (or landlord, worker)", async () => {
  const signUp = await ctx.api("POST", "/auth/register", {
    body: { email: "pretender@example.test", name: "former  Tenant", password: "password123", role: "tenant" },
  });
  assert.equal(signUp.status, 400);
  assert.equal(signUp.body.errors[0].field, "name");

  const someone = await ctx.signUp("worker");
  const rename = await ctx.api("PATCH", "/auth/me", { token: someone.token, body: { name: "Former landlord" } });
  assert.equal(rename.status, 400);
});
