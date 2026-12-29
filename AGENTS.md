# AGENTS.md

Guide for AI coding agents working on `react-native-ble-lite`, a React Native New Architecture **TurboModule** library.

## Architecture

- **JS / Codegen Spec**: `src/NativeBleLite.ts` defines the `Spec` interface registered as `'BleLite'` via `TurboModuleRegistry.getEnforcing<Spec>('BleLite')`.
- **Public API**: `src/index.ts` wraps the native spec and exports typed public functions and types.
- **Android**: `android/src/main/java/com/blelite/BleLiteModule.kt` extends the Codegen-generated `NativeBleLiteSpec`; `BleLitePackage.kt` registers it via `BaseReactPackage` with `isTurboModule = true`.
- **iOS**: `ios/BleLite.h` and `ios/BleLite.mm` conform to `NativeBleLiteSpec` and return `NativeBleLiteSpecJSI` from `getTurboModule:`.
- **Podspec**: `react-native-ble-lite.podspec` uses `install_modules_dependencies(s)`.
- **Build & Codegen**: `react-native-builder-bob` outputs CommonJS, ESM, TypeScript declarations, and Codegen artifacts to `lib/`.

## Key Invariants

1. **Module name must match everywhere**: `'BleLite'` in `src/NativeBleLite.ts`, `BleLiteModule.NAME` on Android, and `BleLite` / `RCT_EXPORT_MODULE()` on iOS.
2. **Codegen compatibility**: `src/NativeBleLite.ts` must only use types supported by React Native Codegen.
3. **Cross-platform parity**: Every method or event added to `Spec` must be implemented on **both** Android (Kotlin) and iOS (Objective-C++).
4. **Strict TypeScript**: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, and `verbatimModuleSyntax` are enabled.
5. **100% unit test coverage** on `src/` (excluding `__tests__` and `__mocks__`).

## Commands

- `pnpm run verify` — run `typecheck`, `lint`, `format:check`, `test:coverage`, and `build`.
- `pnpm run typecheck` — run `tsc --noEmit`.
- `pnpm run lint` / `pnpm run lint:fix` — Oxlint (strict, type-aware via `oxlint-tsgolint`, warnings denied).
- `pnpm run format` / `pnpm run format:check` — Oxfmt (strict formatting + sorted imports & `package.json`).
- `pnpm run test` / `pnpm run test:coverage` — Jest unit tests.
- `pnpm run build` — build with `react-native-builder-bob`.

## Agent Assets

- Rules: `.agents/rules/turbomodule.md`, `.agents/rules/graphify.md`
- Workflows: `.agents/workflows/verify.md`, `.agents/workflows/new-turbo-method.md`, `.agents/workflows/release.md`
- Skills: `.agents/skills/turbo-module-spec/`, `.agents/skills/native-bridge-parity/`, `.agents/skills/testing-turbomodules/`

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`). Enforced by Commitlint and used by `semantic-release`.
