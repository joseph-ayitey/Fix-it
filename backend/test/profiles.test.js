// Profiles (roadmap phase 5): editing your own profile, password and email, profile
// photos and who may download them, and which contact details each person on an issue sees.

import { test, before } from "node:test";
import assert from "node:assert/strict";
import { startServer, TINY_PNG } from "./helpers.js";

const ctx = startServer();

let landlord;
let tenant;
let worker;
let stranger; // a tenant of another landlord: shares nothing with the others
let property;
let issue;

const patchMe = (who, body) => ctx.api("PATCH", "/auth/me", { token: who.token, body });
const uploadPhoto = (who, data = TINY_PNG) =>
  ctx.upload("/auth/me/photo", { token: who.token, method: "PUT", field: "photo", files: [{ name: "me.png", data }] });

before(async () => {
  landlord = await ctx.signUp("landlord");
  tenant = await ctx.signUp("tenant");
  worker = await ctx.signUp("worker");
  stranger = await ctx.signUp("tenant");
  property = (await ctx.api("POST", "/properties", { token: landlord.token, body: { address: "Profile street 1, Barcelona" } })).body;
  await ctx.api("POST", "/properties/join", { token: tenant.token, body: { code: property.joinCode } });
  issue = (
    await ctx.api("POST", "/issues", {
      token: tenant.token,
      body: { propertyId: property.id, title: "Boiler is off", description: "No hot water since this morning.", category: "heating" },
    })
  ).body;
  await ctx.api("POST", "/offers", { token: landlord.token, body: { issueId: issue.id, workerId: worker.user.id } });
  const offer = (await ctx.api("GET", "/offers", { token: worker.token })).body.items.find((o) => o.issue.id === issue.id);
  assert.equal((await ctx.api("POST", `/offers/${offer.id}/accept`, { token: worker.token })).status, 200);

  await patchMe(landlord, { phone: "+34 600 000 001", company: "Garcia Lets" });
  await patchMe(tenant, { phone: "+34 600 000 002", accessNotes: "Ring bell 2, there's a dog", visitTimes: "Weekdays after 17:00" });
  await patchMe(worker, { phone: "+34 600 000 003", bio: "Boilers and radiators, 10 years." });
});

test("everyone sees their own profile fields, and only their role's", async () => {
  const me = async (who) => (await ctx.api("GET", "/auth/me", { token: who.token })).body.user;
  const l = await me(landlord);
  assert.equal(l.phone, "+34 600 000 001");
  assert.equal(l.company, "Garcia Lets");
  assert.equal(l.photoUrl, null);
  assert.ok(!("accessNotes" in l) && !("bio" in l));

  const t = await me(tenant);
  assert.equal(t.accessNotes, "Ring bell 2, there's a dog");
  assert.equal(t.visitTimes, "Weekdays after 17:00");
  assert.ok(!("company" in t) && !("trade" in t));

  const w = await me(worker);
  assert.equal(w.bio, "Boilers and radiators, 10 years.");
  assert.equal(w.available, true);
});

test("another role's fields are refused, and an empty value clears an optional field", async () => {
  const wrong = await patchMe(tenant, { company: "Not mine", bio: "nope" });
  assert.equal(wrong.status, 400);
  assert.deepEqual(wrong.body.errors.map((e) => e.field).sort(), ["bio", "company"]);

  const res = await patchMe(worker, { available: false, bio: "" });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.available, false);
  assert.equal(res.body.user.bio, null);
  await patchMe(worker, { available: true, bio: "Boilers and radiators, 10 years." });
});

test("a phone number may only contain digits and + ( ) . / - and spaces", async () => {
  const res = await patchMe(tenant, { phone: "call me maybe" });
  assert.equal(res.status, 400);
  assert.equal(res.body.errors[0].field, "phone");
});

test("changing the password needs the current one, and the new one works", async () => {
  const someone = await ctx.signUp("tenant");
  const wrong = await ctx.api("POST", "/auth/me/password", { token: someone.token, body: { currentPassword: "nope-nope", newPassword: "brand-new-pass" } });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.errors[0].field, "currentPassword");

  const ok = await ctx.api("POST", "/auth/me/password", { token: someone.token, body: { currentPassword: "password123", newPassword: "brand-new-pass" } });
  assert.equal(ok.status, 204);
  const email = someone.user.email;
  assert.equal((await ctx.api("POST", "/auth/login", { body: { email, password: "password123" } })).status, 401);
  assert.equal((await ctx.api("POST", "/auth/login", { body: { email, password: "brand-new-pass" } })).status, 200);
});

test("changing the email needs the password, and the new email must be free", async () => {
  const someone = await ctx.signUp("worker");
  const taken = await ctx.api("POST", "/auth/me/email", { token: someone.token, body: { email: landlord.user.email, currentPassword: "password123" } });
  assert.equal(taken.status, 409);

  const res = await ctx.api("POST", "/auth/me/email", { token: someone.token, body: { email: "New.Address@Example.test", currentPassword: "password123" } });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.email, "new.address@example.test");
  assert.equal((await ctx.api("POST", "/auth/login", { body: { email: "new.address@example.test", password: "password123" } })).status, 200);
});

test("a profile photo can be uploaded, replaced and removed; only real images are accepted", async () => {
  const notImage = await uploadPhoto(tenant, Buffer.from("this is not an image at all"));
  assert.equal(notImage.status, 400);
  assert.equal(notImage.body.errors[0].field, "photo");

  const first = await uploadPhoto(tenant);
  assert.equal(first.status, 200);
  assert.match(first.body.user.photoUrl, new RegExp(`^/api/users/${tenant.user.id}/photo\\?v=\\d+$`));

  const got = await ctx.raw(first.body.user.photoUrl, { token: tenant.token });
  assert.equal(got.status, 200);
  assert.equal(got.headers.get("content-type"), "image/png");
  assert.ok(got.bytes.equals(TINY_PNG));

  const removed = await ctx.api("DELETE", "/auth/me/photo", { token: tenant.token });
  assert.equal(removed.body.user.photoUrl, null);
  assert.equal((await ctx.raw(first.body.user.photoUrl, { token: tenant.token })).status, 404);
});

test("a photo can be seen by the people on a shared issue, not by strangers", async () => {
  const { body } = await uploadPhoto(tenant);
  const url = body.user.photoUrl;
  for (const who of [tenant, landlord, worker]) assert.equal((await ctx.raw(url, { token: who.token })).status, 200);
  assert.equal((await ctx.raw(url, { token: stranger.token })).status, 404);
  assert.equal((await ctx.raw(url)).status, 401);
});

test("landlords see every worker's photo in the directory, with bio and availability", async () => {
  await uploadPhoto(worker);
  const otherLandlord = await ctx.signUp("landlord");
  const res = await ctx.api("GET", "/team/directory?trade=plumber", { token: otherLandlord.token });
  const listed = res.body.items.find((w) => w.id === worker.user.id);
  assert.equal(listed.bio, "Boilers and radiators, 10 years.");
  assert.equal(listed.available, true);
  assert.equal((await ctx.raw(listed.photoUrl, { token: otherLandlord.token })).status, 200);
  // A tenant who has nothing to do with this worker can't fetch it.
  assert.equal((await ctx.raw(listed.photoUrl, { token: stranger.token })).status, 404);
});

test("on an active issue: phones between landlord and the others, access notes for landlord and worker", async () => {
  const view = async (who) => {
    const people = (await ctx.api("GET", `/issues/${issue.id}`, { token: who.token })).body.people;
    return Object.fromEntries(people.map((p) => [p.role, p]));
  };

  const asLandlord = await view(landlord);
  assert.equal(asLandlord.tenant.phone, "+34 600 000 002");
  assert.equal(asLandlord.tenant.accessNotes, "Ring bell 2, there's a dog");
  assert.equal(asLandlord.worker.phone, "+34 600 000 003");

  const asWorker = await view(worker);
  assert.equal(asWorker.landlord.phone, "+34 600 000 001");
  assert.equal(asWorker.landlord.company, "Garcia Lets");
  assert.equal(asWorker.tenant.phone, null, "workers never get the tenant's phone");
  assert.equal(asWorker.tenant.accessNotes, "Ring bell 2, there's a dog");
  assert.equal(asWorker.tenant.visitTimes, "Weekdays after 17:00");

  const asTenant = await view(tenant);
  assert.equal(asTenant.landlord.phone, "+34 600 000 001");
  assert.equal(asTenant.worker.phone, null, "tenants never get the worker's phone");
  assert.equal(asTenant.worker.tradeLabel, "Plumber");
  assert.equal(asTenant.tenant.phone, "+34 600 000 002", "you always see your own");
});

test("once an issue is closed, nobody gets phone numbers or access notes any more", async () => {
  const done = (
    await ctx.api("POST", "/issues", {
      token: tenant.token,
      body: { propertyId: property.id, title: "Squeaky door", description: "The bedroom door squeaks loudly.", category: "structural" },
    })
  ).body;
  await ctx.api("PATCH", `/issues/${done.id}/status`, { token: tenant.token, body: { status: "closed" } });
  const people = (await ctx.api("GET", `/issues/${done.id}`, { token: landlord.token })).body.people;
  const t = people.find((p) => p.role === "tenant");
  assert.equal(t.phone, null);
  assert.equal(t.accessNotes, null);
});

test("the interface language: chosen at sign-up, English by default, changeable, and only en/es/fr", async () => {
  const fr = await ctx.signUp("tenant", { language: "fr" });
  assert.equal(fr.user.language, "fr");
  assert.equal((await ctx.signUp("landlord")).user.language, "en");

  const changed = await patchMe(fr, { language: "es" });
  assert.equal(changed.body.user.language, "es");
  assert.equal((await ctx.api("GET", "/auth/me", { token: fr.token })).body.user.language, "es");
  assert.equal((await patchMe(fr, { language: "de" })).status, 400);
});
