---
trigger: always_on
description: Enforce React Native TurboModule Codegen compatibility, native parity, strict TypeScript, and verification.
---

## TurboModule Rules

- Never reintroduce Expo modules (`expo-module.config.json`, `expo-modules-core`, config plugins) unless explicitly requested.
- Keep `src/NativeBleLite.ts` strictly Codegen-compatible and named with the `Native` prefix.
- Keep the registered module name `'BleLite'` identical across `src/NativeBleLite.ts`, `android/src/main/java/com/blelite/BleLiteModule.kt`, `android/src/main/java/com/blelite/BleLitePackage.kt`, and `ios/BleLite.{h,mm}`.
- Whenever changing `Spec` in `src/NativeBleLite.ts`, update:
  1. `src/index.ts` (public typed wrapper and JSDoc)
  2. `android/src/main/java/com/blelite/BleLiteModule.kt`
  3. `ios/BleLite.mm`
  4. `src/__mocks__/react-native.ts` and `src/__tests__/`
- Before finishing any code change, run `pnpm run verify` and fix all errors.
- Follow Conventional Commits (`feat:`, `fix:`, `chore:`, `refactor:`, `test:`, `docs:`).
