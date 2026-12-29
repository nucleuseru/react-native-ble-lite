---
name: turbo-module-spec
description: Author React Native Codegen-compatible TurboModule TypeScript specifications in src/NativeBleLite.ts.
---

# TurboModule Spec Skill

Use this skill when creating or editing `src/NativeBleLite.ts`.

## Requirements

- The file name must begin with `Native` (e.g., `src/NativeBleLite.ts`) and match `codegenConfig.jsSrcsDir` (`"src"`).
- Export an interface named `Spec` extending `TurboModule`.
- Export the default binding using `TurboModuleRegistry.getEnforcing<Spec>('BleLite')`.

## Codegen-Supported Types

- Primitives: `boolean`, `number`, `string`, `void`
- Collections: `Array<T>` / `ReadonlyArray<T>`
- Plain object shapes: inline object types or local `export type` aliases with named fields
- Maps: `{ [key: string]: T }` (avoid `Record<K, V>` if older Codegen rejects it)
- Async: `Promise<T>`
- Nullable: `T | null` or optional properties `prop?: T`
- Events (RN 0.76+): `CodegenTypes.EventEmitter<T>`

## Avoid

- Union types other than `T | null` or `T | undefined`
- Generics, classes, functions returned from methods, `Map`, `Set`, `Date`, `Uint8Array`
- Importing types from external packages inside `Spec`

## Checklist

- [ ] Doc comment on each method describing contract and error behavior
- [ ] Only Codegen-safe types used in parameters and return values
- [ ] Public wrapper and exported types updated in `src/index.ts`
