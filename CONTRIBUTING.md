# Contributing to BOLT BRAWL

Thank you for contributing to **BOLT BRAWL**. Please follow these guidelines to keep the codebase clean, fair, and reliable.

## Development Workflow

1. Fork or branch from `main`.
2. Install dependencies with `npm install`.
3. Run `npm run dev` to start both the Vite client (`5173`) and Express/Socket.IO server (`3001`).
4. Keep the server authoritative: never trust client-submitted damage, health, kills, positions, ranks, or cosmetic unlocks.
5. Preserve all existing comments, docstrings, and Phase 1–4 gameplay mechanics unless intentionally fixing a bug.

## Verification Checklist

Before opening a pull request or pushing changes, verify all checks pass:

```bash
npx tsc --noEmit -p client/tsconfig.json
npx tsc --noEmit -p server/tsconfig.json
npm run build
npm test
```

## Commit & Asset Guidelines

- Write concise, descriptive commit messages scoped to one logical change.
- Never commit `.env`, `server/data/`, API keys, or session secrets.
- For upcoming 3D assets, follow the naming and optimization rules in `assets/3d/README.md`.
