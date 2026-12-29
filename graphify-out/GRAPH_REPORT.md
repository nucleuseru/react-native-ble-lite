# Graph Report - react-native-ble-lite  (2026-12-29)

## Corpus Check
- 44 files · ~17,402 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: (none) 4, .properties 1, .xml 1)

## Summary
- 740 nodes · 1307 edges · 42 communities (29 shown, 13 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 34 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `058b2b58`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- iOS CoreBluetooth Engine
- Android Crypto & Protocol
- iOS Protocol & Framing
- Oxlint Configuration
- Public API & Validation Tests
- Lifecycle API & RN Mock
- iOS CryptoKit & CommonCrypto
- TypeScript Configuration
- Agent Rules & Documentation
- Publish CI Workflow
- iOS ObjC++ TurboModule Bridge
- Android BLE Scanner Radio
- Base64 & UTF-8 Encoding
- Verify CI Workflow
- BleLiteModule
- Lefthook Git Hooks
- Package Metadata & Exports
- DevDependencies Configuration
- Package NPM Scripts
- Oxfmt Formatting Config
- @commitlint/config-conventional@^21.3.0
- oxlint-tsgolint@^7.1.2000
- Spec
- react-native-builder-bob@^0.44.2
- @types/jest@^30.0.0
- Codegen Config Metadata
- Channel Config & Errors
- React Native Peer Dependencies
- PNPM Workspace Config
- Jest Configuration
- Builder Bob Output Config
- Package Bug Tracker
- Semantic Release Config
- Package Repository Metadata
- Mock Event Emitter
- Commitlint Config
- Lefthook Dependency
- Oxlint Dependency

## God Nodes (most connected - your core abstractions)
1. `BleLiteEngine` - 42 edges
2. `BleLiteProtocol` - 35 edges
3. `BleLiteModule` - 31 edges
4. `BleLiteProtocol` - 27 edges
5. `rules` - 26 edges
6. `BleLite` - 24 edges
7. `BleLiteRadio` - 23 edges
8. `compilerOptions` - 20 edges
9. `BleLiteCrypto` - 17 edges
10. `scripts` - 15 edges

## Surprising Connections (you probably didn't know these)
- `Architecture` --references--> `BleLiteModule`  [INFERRED]
  CONTRIBUTING.md → android/src/main/java/com/blelite/BleLiteModule.kt
- `Architecture` --references--> `BleLiteRadio`  [INFERRED]
  CONTRIBUTING.md → android/src/main/java/com/blelite/BleLiteRadio.kt
- `Features` --references--> `BleLite`  [INFERRED]
  CHANGELOG.md → ios/BleLite.h
- `Architecture` --references--> `BleLiteEngine`  [INFERRED]
  CONTRIBUTING.md → ios/BleLiteEngine.swift
- `Key Invariants` --references--> `Spec`  [INFERRED]
  CONTRIBUTING.md → src/NativeBleLite.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Connectionless Encrypted BLE Messaging Stack** — readme_wire_format, readme_single_frame_fast_path, readme_multi_frame_chunked_path, readme_native_crypto, readme_anti_replay_window [EXTRACTED 1.00]
- **New TurboModule Method Development Lifecycle** — agents_workflows_new_turbo_method_workflow, agents_skills_turbo_module_spec_skill_doc, agents_skills_native_bridge_parity_skill_doc, agents_skills_testing_turbomodules_skill_doc, agents_workflows_verify_workflow [EXTRACTED 1.00]

## Communities (42 total, 13 thin omitted)

### Community 0 - "iOS CoreBluetooth Engine"
Cohesion: 0.09
Nodes (4): CoreBluetooth, Foundation, BleLiteEngine, BleLiteEngineDelegate

### Community 1 - "Android Crypto & Protocol"
Cohesion: 0.09
Nodes (9): BleLiteCrypto, ChannelKeys, DecodedMultiFrameEnvelope, BleLiteProtocol, ByteArrayKey, DecodedMessage, EncodedTransmission, PartialMessage (+1 more)

### Community 2 - "iOS Protocol & Framing"
Cohesion: 0.13
Nodes (7): BleLiteProtocol, .activeServiceUuidUpper, .isConfigured, DecodedMessage, EncodedTransmission, PartialMessage, ReplayWindow

### Community 3 - "Oxlint Configuration"
Cohesion: 0.05
Nodes (39): categories, correctness, pedantic, perf, style, suspicious, ignorePatterns, options (+31 more)

### Community 4 - "Public API & Validation Tests"
Cohesion: 0.11
Nodes (34): ReadonlyBytes, getBluetoothState(), onBluetoothStateChanged(), onBroadcastStateChanged(), startScanning(), validPsk, BleLiteErrorCode, BleSubscription (+26 more)

### Community 5 - "Lifecycle API & RN Mock"
Cohesion: 0.09
Nodes (34): clearReplayCache(), destroy(), isAvailable(), onError(), rotateIdentity(), stopBroadcast(), stopScanning(), Listener (+26 more)

### Community 6 - "iOS CryptoKit & CommonCrypto"
Cohesion: 0.12
Nodes (12): CommonCrypto, CryptoKit, BleLiteCrypto, BleLiteCryptoError, cipherFailure, invalidKeyLength, invalidPayloadLength, invalidSaltLength (+4 more)

### Community 7 - "TypeScript Configuration"
Cohesion: 0.06
Nodes (31): compilerOptions, declaration, emitDeclarationOnly, noEmit, outDir, types, exclude, extends (+23 more)

### Community 8 - "Agent Rules & Documentation"
Cohesion: 0.07
Nodes (33): Conventional Commits, AGENTS.md Guide, react-native-ble-lite, TurboModule Rules, Android TurboModule Checklist, Native Bridge Parity Skill, iOS TurboModule Checklist, Codegen Cross-Platform Type Mapping (+25 more)

### Community 9 - "Publish CI Workflow"
Cohesion: 0.07
Nodes (28): GITHUB_TOKEN, jobs, publish, name, on, push, permissions, contents (+20 more)

### Community 10 - "iOS ObjC++ TurboModule Bridge"
Cohesion: 0.06
Nodes (30): [0.1.0] - 2026-12-29, [1.2.0](https://github.com/nucleuseru/react-native-ble-lite/compare/v1.1.0...v1.2.0) (2026-12-29), [1.2.1](https://github.com/nucleuseru/react-native-ble-lite/compare/v1.2.0...v1.2.1) (2026-12-29), [1.2.2](https://github.com/nucleuseru/react-native-ble-lite/compare/v1.2.1...v1.2.2) (2026-12-29), [1.2.3](https://github.com/nucleuseru/react-native-ble-lite/compare/v1.2.2...v1.2.3) (2026-12-29), Bug Fixes, Bug Fixes, Bug Fixes (+22 more)

### Community 11 - "Android BLE Scanner Radio"
Cohesion: 0.09
Nodes (3): BleLiteRadio, ScanCallback, BleLiteRadioListener

### Community 12 - "Base64 & UTF-8 Encoding"
Cohesion: 0.19
Nodes (19): RFC-4648, decodeBase64(), decodeBase64Block(), DecodedSequence, decodeFourByte(), decodeNextSequence(), decodeThreeByte(), decodeTwoByte() (+11 more)

### Community 13 - "Verify CI Workflow"
Cohesion: 0.10
Nodes (20): jobs, verify, name, on, pull_request, push, permissions, contents (+12 more)

### Community 15 - "Lefthook Git Hooks"
Cohesion: 0.12
Nodes (15): commitlint, format, lint, typecheck, commit-msg, commands, run, glob (+7 more)

### Community 16 - "Package Metadata & Exports"
Cohesion: 0.12
Nodes (15): author, description, exports, ./package.json, files, homepage, keywords, license (+7 more)

### Community 17 - "DevDependencies Configuration"
Cohesion: 0.13
Nodes (15): devDependencies, @commitlint/cli@^21.3.0, oxfmt@^0.84.0, @react-native/community-cli-plugin@0.89.1, ts-jest@^29.4.16, @types/node@^22.0.0, @types/react@^19.1.1, typescript@^5.9.3 (+7 more)

### Community 18 - "Package NPM Scripts"
Cohesion: 0.13
Nodes (15): scripts, build, clean, format, format:check, hooks:install, lint, lint:fix (+7 more)

### Community 19 - "Oxfmt Formatting Config"
Cohesion: 0.14
Nodes (13): arrowParens, endOfLine, ignorePatterns, printWidth, $schema, semi, singleQuote, sortImports (+5 more)

### Community 22 - "Spec"
Cohesion: 0.10
Nodes (5): BleLitePackage, Architecture, Development Workflow, Key Invariants, Spec

### Community 25 - "Codegen Config Metadata"
Cohesion: 0.22
Nodes (9): javaPackageName, codegenConfig, android, jsSrcsDir, name, outputDir, type, android (+1 more)

### Community 26 - "Channel Config & Errors"
Cohesion: 0.31
Nodes (8): configure(), onMessageReceived(), startBroadcast(), assertIntInRange(), BleLiteError, normalizeBroadcastOptions(), normalizeChannelConfig(), parseFramingMode()

### Community 28 - "React Native Peer Dependencies"
Cohesion: 0.29
Nodes (7): react@^19.3.0, react-native@0.89.1, peerDependencies, react@*, react-native@*, react, react-native

### Community 30 - "PNPM Workspace Config"
Cohesion: 0.40
Nodes (4): allowBuilds, lefthook, @parcel/watcher, minimumReleaseAgeExclude

### Community 31 - "Jest Configuration"
Cohesion: 0.50
Nodes (3): config, jest@^30.5.2, jest

### Community 32 - "Builder Bob Output Config"
Cohesion: 0.50
Nodes (4): react-native-builder-bob, output, source, targets

### Community 33 - "Package Bug Tracker"
Cohesion: 0.67
Nodes (3): bugs, email, url

### Community 34 - "Semantic Release Config"
Cohesion: 0.67
Nodes (3): release, branches, plugins

### Community 35 - "Package Repository Metadata"
Cohesion: 0.67
Nodes (3): repository, type, url

## Knowledge Gaps
- **35 isolated node(s):** `-init`, `-invalidate`, `-isAvailable`, `-getBluetoothStatereject`, `-generateKeyreject` (+30 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 294 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **13 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Architecture` connect `Spec` to `iOS CoreBluetooth Engine`, `Android BLE Scanner Radio`, `BleLiteModule`?**
  _High betweenness centrality (0.393) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `BleLiteEngine` (e.g. with `Architecture` and `BleLiteProtocol`) actually correct?**
  _`BleLiteEngine` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `-init`, `-invalidate`, `-isAvailable` to the rest of the system?**
  _35 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `iOS CoreBluetooth Engine` be split into smaller, more focused modules?**
  _Cohesion score 0.08888888888888889 - nodes in this community are weakly interconnected._
- **Why does `Spec` connect `Spec` to `Public API & Validation Tests`, `Lifecycle API & RN Mock`?**
  _High betweenness centrality (0.291) - this node is a cross-community bridge._
- **Are the 4 inferred relationships involving `BleLiteModule` (e.g. with `BleLiteProtocol` and `BleLiteRadio`) actually correct?**
  _`BleLiteModule` has 4 INFERRED edges - model-reasoned connections that need verification._
- **Should `Android Crypto & Protocol` be split into smaller, more focused modules?**
  _Cohesion score 0.08701298701298701 - nodes in this community are weakly interconnected._