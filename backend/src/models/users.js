// Users: landlords, tenants and workers (tradespeople landlords offer repairs to).
// Passwords are hashed with scrypt (built into node:crypto) using a per-user random salt,
// and compared in constant time.
//
// Profiles (roadmap phase 5, migration 005): everyone has an optional phone number and
// photo, plus fields for their role. This file returns them only to their owner (the
// signed-in user's own record); what OTHER people see is decided where people meet:
// models/issues.js (an issue's people) and models/team.js (the directory).

import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { iso, one, PG } from "../db/index.js";
import { badRequest, conflict, notFound } from "../utils/errors.js";
import { isFormerName } from "../utils/people.js";

/** "Former tenant" and the like are kept for deactivated accounts (roadmap phase 6). */
function refuseFormerName(name) {
  if (name != null && isFormerName(name)) {
    throw badRequest("that name is kept for deactivated accounts", [{ field: "name", message: "is kept for deactivated accounts" }]);
  }
}

const scrypt = promisify(scryptCb);
const KEY_LENGTH = 64;

export const ROLES = ["landlord", "tenant", "worker"];

/** The interface languages (migration 006). */
export const LANGUAGES = ["en", "es", "fr"];

/** The fields only one role has, as API name -> column. */
const ROLE_FIELDS = {
  worker: { bio: "bio", available: "available" },
  landlord: { company: "company" },
  tenant: { accessNotes: "access_notes", visitTimes: "visit_times" },
};

/** Every profile field PATCH /auth/me can change, as API name -> column. */
const PROFILE_COLUMNS = {
  name: "name",
  phone: "phone",
  language: "language",
  trade: "trade",
  area: "area",
  ...ROLE_FIELDS.worker,
  ...ROLE_FIELDS.landlord,
  ...ROLE_FIELDS.tenant,
};

// Loads a user with the time their photo last changed (never the photo itself).
const SELECT_USER = `SELECT u.*, ph.updated_at AS photo_updated_at FROM users u LEFT JOIN user_photos ph ON ph.user_id = u.id`;

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

async function passwordMatches(password, stored) {
  const [scheme, saltHex, keyHex] = stored.split("$");
  if (scheme !== "scrypt") return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(actual, expected);
}

/**
 * Where to download someone's photo, or null if they have none. The `v` (the time it
 * last changed) makes a new photo a new address, so browsers never show an old one.
 */
export function photoUrl(userId, photoUpdatedAt) {
  return photoUpdatedAt ? `/api/users/${userId}/photo?v=${new Date(photoUpdatedAt).getTime()}` : null;
}

/** The signed-in user's own record, as every API response gives it: never the password hash. */
export function toPublicUser(row) {
  if (!row) return row;
  const user = {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    phone: row.phone ?? null,
    language: row.language ?? "en",
    photoUrl: photoUrl(row.id, row.photo_updated_at),
    createdAt: iso(row.created_at),
  };
  if (row.role === "worker") Object.assign(user, { trade: row.trade, area: row.area, bio: row.bio ?? null, available: row.available ?? true });
  if (row.role === "landlord") user.company = row.company ?? null;
  if (row.role === "tenant") Object.assign(user, { accessNotes: row.access_notes ?? null, visitTimes: row.visit_times ?? null });
  return user;
}

export async function createUser({ email, name, password, role, trade = null, area = null, language = null }) {
  refuseFormerName(name);
  if (role === "worker" && !trade) {
    throw badRequest("workers need to choose their trade", [{ field: "trade", message: "is required for workers" }]);
  }
  if (role !== "worker" && (trade || area)) {
    throw badRequest("only workers have a trade", [{ field: "trade", message: "is only for worker accounts" }]);
  }
  const passwordHash = await hashPassword(password);
  try {
    const row = await one(
      `INSERT INTO users (email, name, password_hash, role, trade, area, language) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [email, name, passwordHash, role, trade, area, language ?? "en"],
    );
    return toPublicUser(row);
  } catch (err) {
    if (err.code === PG.UNIQUE_VIOLATION) throw conflict("an account with that email already exists");
    throw err;
  }
}

/**
 * Change your own profile. Only the fields in `changes` change; null clears an optional
 * field. Fields for another role are refused, so a tenant can't set a trade.
 */
export async function updateProfile(user, changes) {
  const errors = [];
  for (const field of Object.keys(changes)) {
    const otherRole = Object.entries(ROLE_FIELDS).find(([role, fields]) => role !== user.role && field in fields);
    if (otherRole) errors.push({ field, message: `is only for ${otherRole[0]} accounts` });
  }
  if (user.role !== "worker" && ("trade" in changes || "area" in changes)) {
    errors.push({ field: "trade" in changes ? "trade" : "area", message: "is only for worker accounts" });
  }
  if (user.role === "worker" && "trade" in changes && changes.trade === null) errors.push({ field: "trade", message: "is required for workers" });
  if ("name" in changes && changes.name === null) errors.push({ field: "name", message: "is required" });
  if ("name" in changes && changes.name !== null && isFormerName(changes.name)) errors.push({ field: "name", message: "is kept for deactivated accounts" });
  if ("language" in changes && changes.language === null) errors.push({ field: "language", message: "is required" });
  if ("available" in changes && changes.available === null) errors.push({ field: "available", message: "must be true or false" });
  if (errors.length) throw badRequest(errors.map((e) => `${e.field} ${e.message}`).join("; "), errors);

  const sets = [];
  const values = [user.id];
  for (const [field, value] of Object.entries(changes)) {
    if (!(field in PROFILE_COLUMNS)) continue; // other roles' fields were refused above
    values.push(value);
    sets.push(`${PROFILE_COLUMNS[field]} = $${values.length}`);
  }
  if (sets.length) await one(`UPDATE users SET ${sets.join(", ")} WHERE id = $1 RETURNING id`, values);
  return findUserById(user.id);
}

/** Check the password of a signed-in user before a sensitive change. Throws 400 if wrong. */
export async function requirePassword(userId, password) {
  const row = await one(`SELECT password_hash FROM users WHERE id = $1`, [userId]);
  if (!row || !(await passwordMatches(password, row.password_hash))) {
    throw badRequest("your current password is incorrect", [{ field: "currentPassword", message: "is incorrect" }]);
  }
}

/** Change your password. Needs the current one. */
export async function changePassword(user, { currentPassword, newPassword }) {
  await requirePassword(user.id, currentPassword);
  await one(`UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING id`, [user.id, await hashPassword(newPassword)]);
}

/** Change the email you sign in with. Needs your password; the new email must be free. */
export async function changeEmail(user, { email, currentPassword }) {
  await requirePassword(user.id, currentPassword);
  try {
    await one(`UPDATE users SET email = $2 WHERE id = $1 RETURNING id`, [user.id, email]);
  } catch (err) {
    if (err.code === PG.UNIQUE_VIOLATION) throw conflict("an account with that email already exists");
    throw err;
  }
  return findUserById(user.id);
}

/** Save (or replace) your profile photo. `photo` comes from utils/photos.js checkPhotos(). */
export async function setProfilePhoto(user, photo) {
  await one(
    `INSERT INTO user_photos (user_id, data, mime_type, size_bytes, updated_at) VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, mime_type = EXCLUDED.mime_type,
       size_bytes = EXCLUDED.size_bytes, updated_at = now()
     RETURNING user_id`,
    [user.id, photo.data, photo.mimeType, photo.sizeBytes],
  );
  return findUserById(user.id);
}

export async function removeProfilePhoto(user) {
  await one(`DELETE FROM user_photos WHERE user_id = $1 RETURNING user_id`, [user.id]);
  return findUserById(user.id);
}

/**
 * Someone's photo, for `viewer`, only if they already see that person somewhere in the
 * app: themselves; a worker in the landlord directory; their landlord or tenant; a
 * landlord and worker connected by a job offer or by working together; and the people
 * on an issue they share. Anyone else gets a 404, as if there were no photo.
 */
export async function getProfilePhotoFor(viewer, personId) {
  const row = await one(
    `SELECT ph.data, ph.mime_type FROM user_photos ph JOIN users person ON person.id = ph.user_id
     WHERE ph.user_id = $2 AND (
       $1 = $2
       OR ($3 = 'landlord' AND person.role = 'worker')
       OR EXISTS (SELECT 1 FROM tenancies t JOIN properties p ON p.id = t.property_id
                  WHERE (p.landlord_id = $1 AND t.tenant_id = $2) OR (p.landlord_id = $2 AND t.tenant_id = $1))
       OR EXISTS (SELECT 1 FROM landlord_workers lw
                  WHERE (lw.landlord_id = $1 AND lw.worker_id = $2) OR (lw.landlord_id = $2 AND lw.worker_id = $1))
       OR EXISTS (SELECT 1 FROM job_offers o
                  WHERE (o.landlord_id = $1 AND o.worker_id = $2) OR (o.landlord_id = $2 AND o.worker_id = $1))
       OR EXISTS (SELECT 1 FROM issues i JOIN properties p ON p.id = i.property_id
                  WHERE $1 IN (p.landlord_id, i.reported_by, i.assigned_worker_id)
                    AND $2 IN (p.landlord_id, i.reported_by, i.assigned_worker_id))
     )`,
    [viewer.id, personId, viewer.role],
  );
  if (!row) throw notFound("photo not found");
  return { data: row.data, mimeType: row.mime_type };
}

/** @returns {Promise<object|null>} the public user if email + password match, else null */
export async function authenticate(email, password) {
  const row = await one(`${SELECT_USER} WHERE lower(u.email) = lower($1)`, [email]);
  if (!row) {
    // Hash anyway so "no such email" and "wrong password" take the same time.
    await hashPassword(password);
    return null;
  }
  return (await passwordMatches(password, row.password_hash)) ? toPublicUser(row) : null;
}

/** An active account by id; a deactivated one is treated as gone (its tokens stop working). */
export async function findUserById(id) {
  return toPublicUser(await one(`${SELECT_USER} WHERE u.id = $1 AND u.deactivated_at IS NULL`, [id]));
}

export async function findUserByEmail(email) {
  return toPublicUser(await one(`${SELECT_USER} WHERE lower(u.email) = lower($1)`, [email]));
}
