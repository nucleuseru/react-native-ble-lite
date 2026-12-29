---
name: testing-turbomodules
description: Write deterministic Jest unit tests for React Native TurboModules with mocked TurboModuleRegistry.
---

# Testing TurboModules Skill

Use this skill when adding or updating tests under `src/__tests__/`.

## Conventions

- Tests live in `src/__tests__/*.test.ts` and are excluded from published npm files and `tsconfig.build.json`.
- `react-native` is mapped to `src/__mocks__/react-native.ts` via `jest.config.ts`.
- Jest runs with `clearMocks: true`. When testing module-load behavior such as `TurboModuleRegistry.getEnforcing('BleLite')`, wrap `require('../index')` inside `jest.isolateModules(() => { ... })`.
- Coverage threshold is **100%** across branches, functions, lines, and statements.

## Checklist

- [ ] Every public function in `src/index.ts` has direct tests
- [ ] Mock implementations in `src/__mocks__/react-native.ts` match `Spec`
- [ ] Error propagation and edge cases are asserted explicitly
- [ ] `pnpm run test:coverage` passes with 100% coverage
