---
name: release
description: Prepare and verify changes for semantic-release publishing.
---

# Workflow: release

1. Ensure the working tree is clean on a branch targeting `main`.
2. Run `pnpm run verify` and confirm every check passes.
3. Confirm commit messages follow Conventional Commits (`feat:`, `fix:`, `chore:`, etc.) so `semantic-release` computes the intended version bump.
4. Check `package.json` `files` and `exports` entries match the build output in `lib/`.
5. Do not manually bump `package.json` version or edit `CHANGELOG.md` — `.github/workflows/publish.yml` handles versioning and publishing via `semantic-release` on push to `main`.
