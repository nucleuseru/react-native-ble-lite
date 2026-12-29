## [1.2.3](https://github.com/nucleuseru/react-native-ble-lite/compare/v1.2.2...v1.2.3) (2026-12-29)


### Bug Fixes

* **ci:** use npm stage publish with semantic-release ([581b1e7](https://github.com/nucleuseru/react-native-ble-lite/commit/581b1e77a71ec17fdfce799369e6ef55101ecc0b))

## [1.2.2](https://github.com/nucleuseru/react-native-ble-lite/compare/v1.2.1...v1.2.2) (2026-12-29)


### Bug Fixes

* **ci:** upgrade npm to latest for OIDC trusted publishing ([e18445b](https://github.com/nucleuseru/react-native-ble-lite/commit/e18445bf3fda9f12eec63443b2c001bc20626aed))

## [1.2.1](https://github.com/nucleuseru/react-native-ble-lite/compare/v1.2.0...v1.2.1) (2026-12-29)


### Bug Fixes

* ignore auto-generated CHANGELOG.md in oxfmt ([fdce7fb](https://github.com/nucleuseru/react-native-ble-lite/commit/fdce7fbdd005920c80eb129353a34bc17d0cffe1))

# [1.2.0](https://github.com/nucleuseru/react-native-ble-lite/compare/v1.1.0...v1.2.0) (2026-12-29)


### Features

* implement connectionless secure BLE advertising and scanning ([594f77f](https://github.com/nucleuseru/react-native-ble-lite/commit/594f77ff9344a87516a4a1caea2bd3b17e693e78))

# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Conventional Commits](https://www.conventionalcommits.org/), and releases are automated with [semantic-release](https://github.com/semantic-release/semantic-release).

## [0.1.0] - 2026-12-29

### Features

- Initial React Native New Architecture TurboModule (`BleLite`) for connectionless, authenticated, encrypted BLE communication.
- Cross-platform wire format using a 16-bit Discovery Service UUID and 128-bit Data Frame UUIDs.
- Dual framing paths: single-frame fast path (AES-256-CTR + 64-bit HMAC-SHA256) and multi-frame chunked path (AES-256-GCM with bounded out-of-order reassembly).
- Native cryptography implementations in Kotlin (`javax.crypto`) and Swift (`CryptoKit` / `CommonCrypto`) with HKDF-SHA256 key derivation and key zeroization.
- Per-sender RFC 6479 64-bit sliding anti-replay windows, raw frame deduplication, and self-frame suppression.
- Hermes-safe Base64 and UTF-8 encoding utilities, strict TypeScript validation, and 100% unit test coverage.
