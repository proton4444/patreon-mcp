# AGENTS.md — patreon-mcp

Instructions for agents operating in this repository.

## What This Repo Is

A Model Context Protocol (MCP) server for automating Patreon content management via both the Patreon OAuth API and Playwright browser automation. Runs as a local MCP server connected to Claude Desktop or Claude Code.

## Setup

```bash
cp .env.example .env        # fill in Patreon OAuth credentials
npm install
npx playwright install      # install browser binaries
npm run dev                 # development mode (ts-node)
npm run build && npm start  # production mode
```

Claude Desktop config: copy `claude-desktop-config.example.json` to `claude-desktop-config.json` and update the path to match your local install. This file is gitignored — do not commit it.

## Credentials Required

All credentials live in `.env` (gitignored). See `.env.example` for the full list. The required fields validated at startup are:
- `PATREON_CLIENT_ID`
- `PATREON_CLIENT_SECRET`

OAuth tokens (`PATREON_ACCESS_TOKEN`, `PATREON_REFRESH_TOKEN`) are needed for API tools. Browser tools use `PATREON_EMAIL` / `PATREON_PASSWORD` for Playwright login.

## Security Rules for Agents

- **Never commit `.env`** — it is gitignored; treat any accidental commit as a credential rotation event
- **Never commit `claude-desktop-config.json`** — it is gitignored; use the `.example.json` as the template
- Do not log credential values — `config.ts` exports `exportSafeConfig()` which redacts sensitive fields; use that for debug output
- Browser sessions (Playwright) are ephemeral — do not store session cookies or auth state in tracked files

## Code Layout

| Path | Purpose |
|---|---|
| `src/index.ts` | MCP server entrypoint, tool registration |
| `src/tools/` | Individual MCP tool implementations |
| `src/rules/` | Browser rule engine (pattern → action routing) |
| `src/utils/config.ts` | Config manager — reads `.env`, validates required vars |
| `src/utils/logger.ts` | Logger utility |
| `src/types/patreon.ts` | Shared TypeScript types |
| `browser-rules.json` | Runtime rule definitions for browser automation |
| `claude-desktop-config.example.json` | Template for Claude Desktop MCP config |

## Before Modifying Code

- `config.ts` — changing required env vars means updating `.env.example` to match
- `src/tools/` — MCP tools are registered in `src/index.ts`; new tools need registration there
- `browser-rules.json` — changes take effect at runtime without rebuild
