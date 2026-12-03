// A small client for the FixIt REST API (backend/openapi.yaml). The MCP server only ever
// talks to FixIt through this: never to the database. So the API's sign-in, role rules,
// validation and "other people's data is a 404" all apply to the AI exactly as they apply
// to the web app.

/** An error answer from the API, carrying its RFC 9457 Problem Details body. */
export class ApiError extends Error {
  constructor(status, problem) {
    super(problem?.detail || problem?.title || `FixIt answered ${status}`);
    this.status = status;
    this.problem = problem ?? null;
  }
}

/**
 * @param {object} options
 * @param {string} options.baseUrl   e.g. http://localhost:3000/api
 * @param {string} [options.email]   sign in with these (the token is renewed when it expires)…
 * @param {string} [options.password]
 * @param {string} [options.token]   …or use a token you already have
 * @param {typeof fetch} [options.fetch]
 */
export function createApi({ baseUrl, email, password, token, fetch: fetchFn = globalThis.fetch }) {
  if (!baseUrl) throw new Error("FIXIT_API_URL is missing");
  if (!token && !(email && password)) {
    throw new Error("Set FIXIT_EMAIL and FIXIT_PASSWORD (or FIXIT_TOKEN) so the MCP server can sign in to FixIt");
  }
  const root = baseUrl.replace(/\/+$/, "");
  let currentToken = token ?? null;
  let me = null;

  async function send(method, path, { query, body, auth = true } = {}) {
    const url = new URL(root + path);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
    }
    const headers = { Accept: "application/json, application/problem+json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (auth) headers.Authorization = `Bearer ${currentToken}`;

    let res;
    try {
      res = await fetchFn(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (err) {
      throw new ApiError(0, {
        title: "FixIt is not reachable",
        detail: `Couldn't reach the FixIt API at ${root} (${err.cause?.code ?? err.message}). Is the backend running? (cd backend && npm run dev)`,
      });
    }
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { title: text.slice(0, 200) };
    }
    if (!res.ok) throw new ApiError(res.status, data);
    return data;
  }

  async function signIn() {
    const result = await send("POST", "/auth/login", { body: { email, password }, auth: false });
    currentToken = result.token;
    me = result.user;
  }

  /** Call an endpoint as the signed-in user. Signs in first if needed, and once more if the token expired. */
  async function request(method, path, options = {}) {
    if (!currentToken) await signIn();
    try {
      return await send(method, path, options);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && email && password) {
        await signIn();
        return send(method, path, options);
      }
      throw err;
    }
  }

  return {
    request,
    /** The signed-in user (cached after the first call). */
    async me() {
      if (!me) me = (await request("GET", "/auth/me")).user;
      return me;
    },
  };
}
