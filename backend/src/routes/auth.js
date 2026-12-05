import { Router } from "express";
import {
  authenticate,
  changeEmail,
  changePassword,
  createUser,
  removeProfilePhoto,
  LANGUAGES,
  ROLES,
  setProfilePhoto,
  updateProfile,
} from "../models/users.js";
import { deactivateAccount, deactivationPlan } from "../models/deactivation.js";
import { checkPhotos } from "../utils/photos.js";
import { TRADES } from "../utils/people.js";
import { requireAuth } from "../middleware/auth.js";
import { signToken } from "../utils/token.js";
import { badRequest, unauthorized } from "../utils/errors.js";
import { validate } from "../utils/validate.js";

const router = Router();

// POST /api/auth/register  { email, name, password, role }  -> 201 { token, user }
router.post("/register", async (req, res) => {
  const input = validate(req.body, {
    email: { type: "email", required: true, max: 320 },
    name: { required: true, max: 200 },
    password: { required: true, min: 8, max: 200 },
    role: { required: true, oneOf: ROLES },
    trade: { oneOf: Object.keys(TRADES) }, // workers only: required for them
    area: { max: 200 }, // workers only: where they work, e.g. "Barcelona"
    language: { oneOf: LANGUAGES }, // the interface language they signed up in; default English
  });
  const user = await createUser(input);
  res.status(201).json({ token: signToken(user), user });
});

// POST /api/auth/login  { email, password }  -> 200 { token, user }
router.post("/login", async (req, res) => {
  const { email, password } = validate(req.body, {
    email: { type: "email", required: true, max: 320 },
    password: { required: true, max: 200 },
  });
  const user = await authenticate(email, password);
  if (!user) throw unauthorized("email or password is incorrect");
  res.json({ token: signToken(user), user });
});

// GET /api/auth/me  -> the signed-in user
router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// PATCH /api/auth/me: update your own profile (roadmap phase 5). Only the fields you
// send change; an empty value clears an optional field. Some fields are for one role only.
router.patch("/me", requireAuth, async (req, res) => {
  const { available, ...text } = req.body;
  const input = validate(text, {
    name: { min: 1, max: 200 },
    phone: { max: 40 },
    language: { oneOf: LANGUAGES },
    trade: { oneOf: Object.keys(TRADES) },
    area: { max: 200 },
    bio: { max: 1000 },
    company: { max: 200 },
    accessNotes: { max: 1000 },
    visitTimes: { max: 200 },
  });
  // validate() turns omitted fields into null; only pass on what was actually sent.
  const changes = Object.fromEntries(Object.keys(text).map((k) => [k, input[k]]));
  if ("available" in req.body) changes.available = available; // a boolean; the contract checked it
  res.json({ user: await updateProfile(req.user, changes) });
});

// POST /api/auth/me/password  { currentPassword, newPassword }  -> 204
router.post("/me/password", requireAuth, async (req, res) => {
  const input = validate(req.body, {
    currentPassword: { required: true, max: 200 },
    newPassword: { required: true, min: 8, max: 200 },
  });
  await changePassword(req.user, input);
  res.status(204).end();
});

// POST /api/auth/me/email  { email, currentPassword }  -> 200 { user }
router.post("/me/email", requireAuth, async (req, res) => {
  const input = validate(req.body, {
    email: { type: "email", required: true, max: 320 },
    currentPassword: { required: true, max: 200 },
  });
  res.json({ user: await changeEmail(req.user, input) });
});

// PUT /api/auth/me/photo: multipart/form-data with one image in "photo" (parsed in server.js)
router.put("/me/photo", requireAuth, async (req, res) => {
  if (!req.files?.length) throw badRequest("choose a photo to upload", [{ field: "photo", message: "is required" }]);
  const [photo] = checkPhotos(req.files, "photo");
  res.json({ user: await setProfilePhoto(req.user, photo) });
});

// DELETE /api/auth/me/photo: back to initials
router.delete("/me/photo", requireAuth, async (req, res) => {
  res.json({ user: await removeProfilePhoto(req.user) });
});

// GET /api/auth/me/deactivation: what deactivating would do, and what's in the way (phase 6)
router.get("/me/deactivation", requireAuth, async (req, res) => {
  res.json(await deactivationPlan(req.user));
});

// POST /api/auth/me/deactivate  { currentPassword }  -> 204. Instant and final.
router.post("/me/deactivate", requireAuth, async (req, res) => {
  const input = validate(req.body, { currentPassword: { required: true, max: 200 } });
  await deactivateAccount(req.user, input);
  res.status(204).end();
});

export default router;
