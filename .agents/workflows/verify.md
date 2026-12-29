---
name: verify
description: Run full typecheck, lint, format, test coverage, and build verification.
---

# Workflow: verify

1. Run `pnpm run verify`.
2. If any step fails:
   - `typecheck`: fix strict TypeScript errors in `src/` or `jest.config.ts`.
   - `lint`: run `pnpm run lint:fix` and resolve remaining strict Oxlint findings manually.
   - `format:check`: run `pnpm run format` (Oxfmt).
   - `test:coverage`: update or add unit tests until coverage is 100%.
   - `build`: fix `tsconfig.build.json`, `react-native-builder-bob`, or Codegen issues.
3. Re-run `pnpm run verify` until it exits with code `0`.
4. Note that Android Gradle and iOS CocoaPods/Xcode builds require native SDK toolchains on the host/CI.
