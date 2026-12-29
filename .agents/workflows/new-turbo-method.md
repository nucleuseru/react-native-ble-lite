---
name: new-turbo-method
description: Add or modify a TurboModule method with full JS, Android, iOS, and test parity.
---

# Workflow: new-turbo-method

1. Read the `turbo-module-spec` skill before editing `src/NativeBleLite.ts`.
2. Add or update the method signature in `src/NativeBleLite.ts` using only Codegen-supported types.
3. Expose a clean, documented public wrapper in `src/index.ts`.
4. Read the `native-bridge-parity` skill and implement the exact matching signature in:
   - `android/src/main/java/com/blelite/BleLiteModule.kt`
   - `ios/BleLite.mm`
5. Read the `testing-turbomodules` skill and update:
   - `src/__mocks__/react-native.ts`
   - `src/__tests__/index.test.ts` (cover success, edge cases, and error paths)
6. Run the `verify` workflow (`pnpm run verify`).
