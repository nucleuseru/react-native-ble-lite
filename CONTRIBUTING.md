# Contributing to react-native-ble-lite

Thank you for your interest in contributing to `react-native-ble-lite`!

## Prerequisites

- **Node.js** `22+`
- **pnpm** `10+`
- **Android Studio / JDK 17** (for verifying Kotlin changes)
- **Xcode + CocoaPods** on macOS (for verifying Swift / Objective-C++ changes)

## Local Setup

```sh
git clone https://github.com/nucleuseru/react-native-ble-lite.git
cd react-native-ble-lite
pnpm install --frozen-lockfile
pnpm run hooks:install
```

## Development Workflow

### Architecture

- `src/NativeBleLite.ts` — React Native Codegen TurboModule `Spec` (module name `'BleLite'`).
- `src/index.ts` — Public typed API wrapping `NativeBleLite`.
- `src/validation.ts` — Input validation, defaults, error codes, and TypeScript types.
- `src/encoding.ts` — Hermes-safe Base64 and UTF-8 encoding utilities.
- `android/src/main/java/com/blelite/` — Kotlin TurboModule (`BleLiteModule`, `BleLitePackage`, `BleLiteRadio`, `BleLiteProtocol`, `BleLiteCrypto`).
- `ios/` — Objective-C++ bridge (`BleLite.h`, `BleLite.mm`) and Swift engine (`BleLiteEngine`, `BleLiteProtocol`, `BleLiteCrypto`).

### Key Invariants

1. **Module name parity**: `'BleLite'` must stay identical across `src/NativeBleLite.ts`, `android/src/main/java/com/blelite/BleLiteModule.kt`, and `ios/BleLite.{h,mm}`.
2. **Codegen compatibility**: Only use React Native Codegen-supported types in `src/NativeBleLite.ts`.
3. **Cross-platform parity**: Every method or event added or changed in `Spec` must be implemented on **both** Android (Kotlin) and iOS (Objective-C++ / Swift).
4. **Strict TypeScript**: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, and `verbatimModuleSyntax` are enabled.
5. **100% unit test coverage**: Maintain 100% coverage on `src/` (excluding `__tests__` and `__mocks__`).
6. **Pure TurboModule**: Do not introduce Expo module configs or dependencies.

## Verification

Before opening a pull request, run the full verification pipeline:

```sh
pnpm run verify
```

This runs:

1. `pnpm run typecheck` (`tsc --noEmit`)
2. `pnpm run lint` (Oxlint, strict + type-aware, warnings denied)
3. `pnpm run format:check` (Oxfmt)
4. `pnpm run test:coverage` (Jest, 100% threshold)
5. `pnpm run build` (`react-native-builder-bob`)

## Commit Messages

This repository uses [Conventional Commits](https://www.conventionalcommits.org/), enforced by Commitlint and Lefthook, and used by `semantic-release` to automate versioning and npm publishing.

Examples:

- `feat: add support for custom advertising timeout`
- `fix(ios): reset reassembly buffer on bluetooth reset`
- `docs: clarify Android 12+ runtime permissions`
- `refactor(android): simplify replay window bitmask`
- `test: cover malformed base64 edge cases`
- `chore: update devDependencies`

## Releases

Merges to `main` automatically trigger `.github/workflows/publish.yml`, which runs `pnpm run verify` and publishes to npm and GitHub Releases via `semantic-release`.
