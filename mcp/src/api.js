// A small client for the FixIt REST API (backend/openapi.yaml). The MCP server only ever
// talks to FixIt through this: never to the database. So the API's sign-in, role rules,
// validation and "other people's data is a 404" all apply to the AI exactly as they apply
// to the web app.
//
// It is careful in four ways (decision record 0013):
// - it never follows a redirect: fetch drops the sign-in header when a redirect leads to
//   another site, and a redirected sign-in would send the password there. It says where
//   FixIt moved instead;
// - every request has a time limit, so a hanging backend can't hang the assistant;
// - an answer that isn't the API's JSON (a web page, an empty 200) is an error, not data;
// - it signs in once at a time, and never again after FixIt refused the password, so it
//   can't lock the account by retrying.

export const DEFAULT_TIMEOUT_MS = 15_000;

/** An error answer from the API, carrying its RFC 9457 Problem Details body. */
export class ApiError extends Error {
  /**
   * @param {number} status  the HTTP status, or 0 when FixIt gave no answer
   * @param {object} [problem]  the Problem Details body (or one written here)
   * @param {{ retryAfter?: string | null }} [extra]
   */
  constructor(status, problem, { retryAfter = null } = {}) {
    super(problem?.detail || problem?.title || `FixIt answered ${status}`);
    this.status = status;
    this.problem = problem ?? null;
    this.retryAfter = retryAfter;
  }
}

/** The API's base URL after a redirect: the new location without the path we asked for. */
function movedTo(location, requested, pathAndQuery) {
  if (!location) return null;
  const target = new URL(location, requested);
  const asked = new URL(requested);
  const suffix = pathAndQuery.split("?")[0];
  const askedBase = asked.pathname.slice(0, asked.pathname.length - suffix.length);
  if (target.pathname.endsWith(suffix)) return `${target.origin}${target.pathname.slice(0, target.pathname.length - suffix.length)}`;
  return `${target.origin}${askedBase}`;
}

/**
 * @param {object} options
 * @param {string} options.baseUrl   e.g. http://localhost:3000/api
 * @param {string} [options.email]   sign in with these (the token is renewed when it expires)…
 * @param {string} [options.password]
 * @param {string} [options.token]   …or use a token you already have
 * @param {number} [options.timeoutMs]  how long to wait for each answer
 * @param {typeof fetch} [options.fetch]
 */
export function createApi({ baseUrl, email, password, token, timeoutMs = DEFAULT_TIMEOUT_MS, fetch: fetchFn = globalThis.fetch }) {
  if (!baseUrl) throw new Error("FIXIT_API_URL is missing");
  if (!token && !(email && password)) {
    throw new Error("Set FIXIT_EMAIL and FIXIT_PASSWORD (or FIXIT_TOKEN) so the MCP server can sign in to FixIt");
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error("FIXIT_TIMEOUT_MS must be a number of milliseconds above 0");
  const root = baseUrl.replace(/\/+$/, "");
  let currentToken = token ?? null;
  let me = null;
  /** The sign-in in progress, shared by every call that needs it at the same moment. */
  let signingIn = null;
  /** Set once FixIt refuses the email and password: no more attempts until a restart. */
  let refused = null;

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
      res = await fetchFn(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (err?.name === "TimeoutError" || err?.name === "AbortError") {
        throw new ApiError(0, {
          title: "FixIt didn't answer in time",
          detail: `FixIt didn't answer ${method} ${path} within ${Math.round(timeoutMs / 1000)} seconds. It may be busy, or its database may be waking up after a quiet period. Try again in a moment.`,
        });
      }
      throw new ApiError(0, {
        title: "FixIt is not reachable",
        detail: `Couldn't reach the FixIt API at ${root} (${err?.cause?.code ?? err?.message}). Is the backend running? (cd backend && npm run dev)`,
      });
    }

    if (res.status >= 300 && res.status < 400) {
      const newBase = movedTo(res.headers.get("location"), url.href, path);
      throw new ApiError(res.status, {
        title: "FixIt has moved",
        detail: newBase
          ? `The FixIt API at ${root} now redirects to ${newBase}. Set FIXIT_API_URL=${newBase} and restart the MCP server. (It doesn't follow redirects: the sign-in would be lost or sent to another site.)`
          : `The FixIt API at ${root} answered with a redirect (${res.status}). Check FIXIT_API_URL and restart the MCP server.`,
      });
    }

    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        const page = /^\s*</.test(text) || (res.headers.get("content-type") ?? "").includes("text/html");
        throw new ApiError(res.status, {
          title: "FixIt didn't answer with JSON",
          detail: `${root}${path} answered ${res.status} with ${page ? "a web page" : "something that isn't JSON"} instead of the API's answer. Check that FIXIT_API_URL points at the API (it ends in /api) and that the backend is running.`,
        });
      }
    }
    if (!res.ok) throw new ApiError(res.status, data ?? { title: `FixIt answered ${res.status}` }, { retryAfter: res.headers.get("retry-after") });
    return data;
  }

  /** Sign in with the email and password. Calls made at the same moment share one sign-in. */
  function signIn() {
    if (refused) return Promise.reject(refused);
    signingIn ??= (async () => {
      try {
        const result = await send("POST", "/auth/login", { body: { email, password }, auth: false });
        if (typeof result?.token !== "string") {
          throw new ApiError(0, {
            title: "Unexpected sign-in answer",
            detail: "FixIt's sign-in answer had no token. The API may have changed how sign-in works: the MCP server (mcp/src/api.js) needs updating.",
          });
        }
        currentToken = result.token;
        me = result.user ?? null;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          refused = new ApiError(401, {
            ...err.problem,
            title: "Sign-in refused",
            detail: `FixIt refused the sign-in with FIXIT_EMAIL and FIXIT_PASSWORD (${err.problem?.detail ?? "wrong email or password"}). The account may also have been deactivated. Fix the settings and restart the MCP server: it won't try again until then, so it can't lock the account by retrying.`,
          });
          throw refused;
        }
        throw err;
      } finally {
        signingIn = null;
      }
    })();
    return signingIn;
  }

  /** Call an endpoint as the signed-in user. Signs in first if needed, and once more if the token expired. */
  async function request(method, path, options = {}) {
    if (!currentToken) await signIn();
    const used = currentToken;
    try {
      return await send(method, path, options);
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 401) throw err;
      if (!(email && password)) {
        throw new ApiError(401, {
          ...err.problem,
          title: "Sign-in token not accepted",
          detail: "FIXIT_TOKEN has expired or isn't valid. Set a new one, or set FIXIT_EMAIL and FIXIT_PASSWORD so the MCP server can sign in by itself, then restart it.",
        });
      }
      // A 401 means the request wasn't carried out, so sending it again is safe, writes too.
      if (currentToken === used) currentToken = null;
      if (!currentToken) await signIn();
      return send(method, path, options);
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
