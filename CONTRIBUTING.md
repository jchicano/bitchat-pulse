# Contributing / Contribuir

This is an unofficial, privacy-first project. Contributions are welcome.

## Guidelines
- English for code and commits; Spanish/English for docs as appropriate
- Privacy: never store/export message content, pubkeys, nicks, event IDs — only aggregates
- Read-only: do not publish events to relays
- Verify assumptions; document unverified items in `FACTS.md` with file/line citations or mark `SIN VERIFICAR`
- Plan first, wait for confirmation for non-trivial changes
- Small commits, tests before marking module complete
- Record non-trivial decisions in `DECISIONS.md`
- No secrets in repo, justify dependencies

## Development
```bash
npm ci
npm test
npm run typecheck
npm run build
```

See `AGENTS.md` for permanent rules.
