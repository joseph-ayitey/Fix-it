# 0005: A report check, done by a local AI agent with rule-based fallback

- **Status:** Accepted
- **Date:** 2026-12-02

## Context
Two things go wrong with tenants' reports, and nothing caught them:
1. **Urgency set too low.** "Water coming through the ceiling" marked *Low* sinks in the
   landlord's inbox, which is sorted urgent-first. That's a safety risk.
2. **Reporting the same problem twice.** When nothing seems to happen, tenants report it
   again, and the landlord gets two issues for one problem.

The week's assignment also asks for an agent in the application (an LLM working in a
loop), and the project must not cost money to run.

## Decision
Add `POST /assistant/report-check` (tag `Assistant`). It takes the same body as
`POST /issues`, changes nothing, and answers with suggestions (`safety`, `urgency`,
`duplicate`) plus the `steps` the check took. The web app calls it when the tenant presses
Send, shows any suggestions, and lets them send anyway or skip the check.

The check is an **agent**: a local model (Ollama, `qwen2.5:3b` by default, free, on the
same machine) gets the report and two tools, `check_danger_signs` and
`find_my_open_issues`. It calls them in a loop (at most 4 rounds), then gives a verdict as
JSON in a fixed shape. The server only trusts what it can check: a duplicate must be one
of the tenant's own open issues at that home, and messages are shortened and built from
templates.

**Built-in rules** (keyword patterns and word overlap, `src/assistant/rules.js`) run on
every check. They decide the safety advice on their own (gas, sparks, smoke: these must
never depend on a small model), suggest Urgent even if the model doesn't, and answer
alone (`checkedBy: rules`) when the model is off (`ASSISTANT_MODEL=off`), unreachable,
or slower than `ASSISTANT_TIMEOUT_MS`. The check never fails because of the AI.

## Alternatives considered
- **A hosted model (Claude, GPT):** better and faster answers, but it costs money per
  check, and tenants' descriptions would leave the server. Swapping the model behind
  `src/assistant/ollama.js` would be a small change if that ever becomes worth it.
- **Rules only:** instant and free, but they miss paraphrases ("the light fitting is
  dripping") and can't judge whether two differently worded reports are the same problem.
  They remain as the fallback.
- **Check duplicates across all tenants of a home:** catches more, but would reveal
  other people's reports to a tenant. Only the tenant's own issues are searched.
- **Run the check as the tenant types:** each check takes seconds to tens of seconds on a
  laptop CPU, so it runs once, on Send.

## Consequences
- One more operation in the contract, validated and tested like the rest; tests use a
  scripted fake model, so they're fast and need no Ollama.
- On a laptop without a graphics chip the AI check takes roughly 10 to 60 seconds; the web
  app shows progress and a "Skip and send now" button.
- A free hosting server is too small to run a model; there the rules answer alone.
- A tenant could try to "talk" the model into odd suggestions through the description.
  The harm is limited: suggestions are only shown to that tenant, about their own issues,
  and nothing is changed without them.
