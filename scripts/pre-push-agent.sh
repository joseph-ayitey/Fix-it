#!/bin/sh
# Runs FixIt's pre-push agent (.claude/agents/pre-push-checker.md) from the terminal,
# without opening Claude Code: it checks everything, fixes what it safely can, checks
# again, and prints a report. It uses your Claude Code sign-in: no API key needed.
#
#   ./scripts/pre-push-agent.sh
#
# What it may run is limited to the list below. Anything else is refused, and it can't
# commit, push or read .env files.

cd "$(dirname "$0")/.." || exit 1

if ! command -v claude >/dev/null 2>&1; then
  echo "Claude Code isn't installed (https://claude.com/claude-code). You can still run the checks: node scripts/check-all.mjs"
  exit 1
fi

exec claude -p "Run the pre-push check: check everything, fix what you safely can, check again, and report." \
  --agent pre-push-checker \
  --permission-mode acceptEdits \
  --disallowedTools "Read(**/.env)" "Edit(**/.env)" "Bash(git commit:*)" "Bash(git push:*)" \
  --allowedTools "Read" "Grep" "Glob" "Edit" \
  "Bash(node scripts/check-all.mjs:*)" "Bash(open -a Docker)" \
  "Bash(git status:*)" "Bash(git diff:*)" \
  "Bash(npm test:*)" "Bash(npx vitest run:*)" "Bash(node --test:*)"
