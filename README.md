# react-native-ble-lite

React Native TurboModule scaffold for a lightweight Bluetooth Low Energy (BLE) library.

> This repository has been reset to a clean New Architecture TurboModule baseline. All previous Expo module code has been removed.

## Structure

```text
src/
  NativeBleLite.ts      # TurboModule Codegen specification
  index.ts              # Public JavaScript API
  __mocks__/            # Jest mocks for React Native
  __tests__/            # Unit tests
android/                # Kotlin TurboModule (BaseReactPackage + NativeBleLiteSpec)
ios/                    # Objective-C++ TurboModule (NativeBleLiteSpec)
react-native-ble-lite.podspec
.agents/
  rules/                # Always-on agent rules
  workflows/            # Reusable agent workflows
  skills/               # Specialized agent skills
.github/workflows/      # CI and semantic-release pipelines
AGENTS.md               # Repository guide for AI coding agents
```

## Scripts

| Command                  | Description                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `pnpm run build`         | Build CJS, ESM, TypeScript declarations, and Codegen artifacts with `react-native-builder-bob` |
| `pnpm run typecheck`     | Run TypeScript type checking (`tsc --noEmit`)                                                  |
| `pnpm run lint`          | Lint source and config files with Oxlint (strict, type-aware)                                  |
| `pnpm run lint:fix`      | Lint and auto-fix issues with Oxlint                                                           |
| `pnpm run format`        | Format files with Oxfmt                                                                        |
| `pnpm run format:check`  | Check formatting with Oxfmt                                                                    |
| `pnpm run test`          | Run Jest unit tests                                                                            |
| `pnpm run test:coverage` | Run Jest with coverage thresholds                                                              |
| `pnpm run verify`        | Run `typecheck`, `lint`, `format:check`, `test:coverage`, and `build`                          |
| `pnpm run hooks:install` | Install Lefthook git hooks (`pre-commit`, `commit-msg`)                                        |

## License

ISC
