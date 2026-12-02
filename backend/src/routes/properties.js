import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  createProperty,
  deleteProperty,
  getPropertyFor,
  joinProperty,
  listPropertiesFor,
  regeocodeProperty,
  removeTenant,
  rotateJoinCode,
  updateProperty,
} from "../models/properties.js";
import { notFound } from "../utils/errors.js";
import { DEFAULT_LIMIT } from "../utils/pagination.js";
import { parseId, validate } from "../utils/validate.js";

function idParam(req, name = "propertyId") {
  const id = parseId(req.params[name]);
  if (!id) throw notFound("property not found");
  return id;
}

export default function propertiesRouter({ geocoder }) {
  const router = Router();
  router.use(requireAuth);

  // GET /api/properties?q=&limit=&cursor=: the properties you can see, newest first
  router.get("/", async (req, res) => {
    const { q, limit, cursor } = req.query;
    res.json(
      await listPropertiesFor(req.user, {
        q: q?.trim() || null,
        limit: limit ? Number(limit) : DEFAULT_LIMIT,
        cursor: cursor ?? null,
      }),
    );
  });

  // POST /api/properties  { address, label? }: landlord adds a property (geocoded)
  router.post("/", requireRole("landlord"), async (req, res) => {
    const input = validate(req.body, {
      address: { required: true, min: 5, max: 500 },
      label: { max: 200 },
    });
    const property = await createProperty(req.user, input, geocoder);
    res.status(201).location(`/api/properties/${property.id}`).json(property);
  });

  // POST /api/properties/join  { code }: tenant links themselves to a property
  router.post("/join", requireRole("tenant"), async (req, res) => {
    const { code } = validate(req.body, { code: { required: true, max: 20 } });
    const { property, joined } = await joinProperty(req.user, code);
    res.status(joined ? 201 : 200).json(property);
  });

  // GET /api/properties/:id
  router.get("/:propertyId", async (req, res) => {
    res.json(await getPropertyFor(req.user, idParam(req)));
  });

  // PATCH /api/properties/:id  { label?, address? }: a new address is looked up again (0006)
  router.patch("/:propertyId", requireRole("landlord"), async (req, res) => {
    const input = validate(req.body, { label: { max: 200 }, address: { required: "address" in req.body, min: 5, max: 500 } });
    const changes = {};
    if ("label" in req.body) changes.label = input.label ?? null;
    if ("address" in req.body) changes.address = input.address;
    res.json(await updateProperty(req.user, idParam(req), changes, geocoder));
  });

  // DELETE /api/properties/:id: only while it has no tenants and no issues (0006)
  router.delete("/:propertyId", requireRole("landlord"), async (req, res) => {
    await deleteProperty(req.user, idParam(req));
    res.status(204).end();
  });

  // POST /api/properties/:id/join-code: issue a new code; the old one stops working
  router.post("/:propertyId/join-code", requireRole("landlord"), async (req, res) => {
    res.json(await rotateJoinCode(req.user, idParam(req)));
  });

  // POST /api/properties/:id/geocode: retry a failed or no-match address lookup
  router.post("/:propertyId/geocode", requireRole("landlord"), async (req, res) => {
    res.json(await regeocodeProperty(req.user, idParam(req), geocoder));
  });

  // DELETE /api/properties/:id/tenants/:tenantId: end a tenancy
  router.delete("/:propertyId/tenants/:tenantId", requireRole("landlord"), async (req, res) => {
    const tenantId = parseId(req.params.tenantId);
    if (!tenantId) throw notFound("tenant not found");
    await removeTenant(req.user, idParam(req), tenantId);
    res.status(204).end();
  });

  return router;
}
