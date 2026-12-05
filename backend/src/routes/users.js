// Other people's profile photos (roadmap phase 5). Only for people who already see that
// person somewhere in the app (models/users.js getProfilePhotoFor); otherwise a 404.

import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { getProfilePhotoFor } from "../models/users.js";
import { notFound } from "../utils/errors.js";
import { parseId } from "../utils/validate.js";

const router = Router();
router.use(requireAuth);

// GET /api/users/:userId/photo?v=...: the image. `v` changes with every new photo, so it
// can be cached for long; private, never by shared caches, never content-sniffed.
router.get("/:userId/photo", async (req, res) => {
  const userId = parseId(req.params.userId);
  if (!userId) throw notFound("photo not found");
  const photo = await getProfilePhotoFor(req.user, userId);
  res.set({
    "Cache-Control": "private, max-age=604800",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'",
  });
  res.type(photo.mimeType).send(photo.data);
});

export default router;
