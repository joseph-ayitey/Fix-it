#!/usr/bin/env node
// Starts the FixIt MCP server over stdio, so an AI client (Claude Code, Claude Desktop)
// can launch it as a local process. Settings come from the environment:
//
//   FIXIT_API_URL    the FixIt API (default http://localhost:3000/api)
//   FIXIT_EMAIL      the FixIt account the assistant works as…
//   FIXIT_PASSWORD
//   FIXIT_TOKEN      …or a sign-in token instead of email + password
//   FIXIT_TIMEOUT_MS how long to wait for each answer from FixIt (default 15000)
//
// stdout carries the MCP protocol, so anything for humans goes to stderr.

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createApi, DEFAULT_TIMEOUT_MS } from "./api.js";
import { createServer } from "./server.js";

try {
  const api = createApi({
    baseUrl: process.env.FIXIT_API_URL || "http://localhost:3000/api",
    email: process.env.FIXIT_EMAIL,
    password: process.env.FIXIT_PASSWORD,
    token: process.env.FIXIT_TOKEN,
    timeoutMs: process.env.FIXIT_TIMEOUT_MS ? Number(process.env.FIXIT_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS,
  });
  await createServer(api).connect(new StdioServerTransport());
  console.error("FixIt MCP server running (stdio)");
} catch (err) {
  console.error(`FixIt MCP server didn't start: ${err.message}`);
  process.exit(1);
}
