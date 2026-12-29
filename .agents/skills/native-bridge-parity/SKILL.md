---
name: native-bridge-parity
description: Implement and verify Android Kotlin and iOS Objective-C++ TurboModule methods matching src/NativeBleLite.ts.
---

# Native Bridge Parity Skill

Use this skill when implementing or reviewing `android/src/main/java/com/blelite/` and `ios/BleLite.{h,mm}`.

## Type Mapping

| Codegen TS | Android (Kotlin) | iOS (Objective-C++) |
| --- | --- | --- |
| `boolean` (sync) | `Boolean` | `NSNumber *` (`@(YES)` / `@(NO)`) |
| `number` (sync) | `Double` | `NSNumber *` |
| `string` (sync) | `String` | `NSString *` |
| `void` | `Unit` (omit return) | `void` |
| `Promise<T>` | `Promise` parameter | `resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject` |
| `ReadonlyArray<T>` | `ReadableArray` | `NSArray *` |
| Object shape | `ReadableMap` / `WritableMap` | `NSDictionary *` / `JS::BleLiteSpec::...` |

## Android Checklist

- `BleLiteModule` extends `NativeBleLiteSpec(reactContext)` and uses `@ReactModule(name = BleLiteModule.NAME)`.
- `BleLitePackage` extends `BaseReactPackage` with `isTurboModule = true`.
- Guard Android runtime permissions and API-level checks explicitly (`Build.VERSION.SDK_INT`).

## iOS Checklist

- `BleLite` conforms to `<NativeBleLiteSpec>`.
- Return `std::make_shared<facebook::react::NativeBleLiteSpecJSI>(params)` from `getTurboModule:`.
- Handle `CoreBluetooth` / main-queue threading carefully; reject promises with stable error codes instead of throwing Objective-C exceptions.
