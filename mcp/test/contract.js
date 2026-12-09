// Checks the fake API in the tests against the real contract (backend/openapi.yaml), so the
// MCP tests fail when the contract changes in a way the MCP server doesn't follow: a
// renamed field, a new required field, a query parameter or an enum value that's gone.
//
// Every request the MCP server sends (query and JSON body) and every answer the fake API
// gives (for its status code) is validated against the operation the contract describes.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { parse } from "yaml";

const CONTRACT_PATH = fileURLToPath(new URL("../../backend/openapi.yaml", import.meta.url));
export const contract = parse(readFileSync(CONTRACT_PATH, "utf8"));

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addFormat("binary", true);
ajv.addSchema({ ...contract, $id: "openapi" });

const deref = (obj) => {
  if (!obj?.$ref) return obj;
  const path = obj.$ref.replace(/^#\//, "").split("/");
  return deref(path.reduce((o, k) => o[k], contract));
};
/** A reference to a place in the contract, from its path segments (JSON pointer, URI-encoded). */
const at = (...segments) => ({
  $ref: `openapi#/${segments.map((s) => encodeURIComponent(String(s).replace(/~/g, "~0").replace(/\//g, "~1"))).join("/")}`,
});
/** Segments of a "#/a/b" $ref. */
const refSegments = (ref) => ref.replace(/^#\//, "").split("/").map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"));

const servers = contract.servers?.[0]?.url ?? "/api";
const operations = Object.entries(contract.paths).flatMap(([template, item]) => {
  const re = new RegExp(`^${template.replace(/\{[^}]+\}/g, "[^/]+")}$`);
  return ["get", "post", "put", "patch", "delete"]
    .filter((m) => item[m])
    .map((m) => ({ method: m.toUpperCase(), template, re, op: item[m], shared: item.parameters ?? [] }));
});

function find(method, path) {
  const found = operations.find((o) => o.method === method && o.re.test(path));
  if (!found) throw new Error(`Contract: no operation ${method} ${path} in openapi.yaml`);
  return found;
}

function check(schema, value, what) {
  const validate = ajv.compile(schema);
  if (!validate(value)) {
    const errors = validate.errors.map((e) => `  ${e.instancePath || "(root)"} ${e.message}${e.params?.additionalProperty ? `: ${e.params.additionalProperty}` : ""}`);
    throw new Error(`Contract: ${what} doesn't match openapi.yaml\n${errors.join("\n")}`);
  }
}

/** Throws if the request (query + JSON body) isn't one the contract accepts. */
export function checkRequest(method, path, query, body) {
  const { template, op, shared } = find(method, path);
  const params = [...shared, ...(op.parameters ?? [])].map(deref).filter((p) => p.in === "query");
  for (const [name, value] of Object.entries(query ?? {})) {
    const param = params.find((p) => p.name === name);
    if (!param) throw new Error(`Contract: ${method} ${template} has no query parameter "${name}"`);
    const s = param.schema;
    const coerced = s.type === "integer" || s.type === "number" ? Number(value) : value;
    // The parameter's schema is checked on its own, so its "#/…" references point into the contract.
    const inContract = JSON.parse(JSON.stringify(s).replaceAll('"#/', '"openapi#/'));
    check(inContract, coerced, `query parameter ${name} of ${method} ${template}`);
  }
  const json = op.requestBody?.content?.["application/json"]?.schema;
  if (body !== undefined) {
    if (!json) throw new Error(`Contract: ${method} ${template} takes no JSON body`);
    check(at("paths", template, method.toLowerCase(), "requestBody", "content", "application/json", "schema"), body, `request body of ${method} ${template}`);
  }
}

/** Throws if the answer isn't what the contract says this operation returns for this status. */
export function checkResponse(method, path, status, body) {
  const { template, op } = find(method, path);
  const raw = op.responses?.[String(status)];
  if (!raw) throw new Error(`Contract: ${method} ${template} never answers ${status}`);
  const base = raw.$ref ? refSegments(raw.$ref) : ["paths", template, method.toLowerCase(), "responses", String(status)];
  const content = deref(raw).content ?? {};
  const type = ["application/json", "application/problem+json"].find((t) => content[t]);
  if (!type) return;
  check(at(...base, "content", type, "schema"), body, `the ${status} answer of ${method} ${template}`);
}

/** The values of an enum schema in the contract, e.g. enumOf("IssueStatus"). */
export const enumOf = (name) => contract.components.schemas[name].enum;

export const apiBase = servers;
