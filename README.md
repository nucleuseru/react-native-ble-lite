# react-native-ble-lite

[![CI](https://github.com/nucleuseru/react-native-ble-lite/actions/workflows/ci.yml/badge.svg)](https://github.com/nucleuseru/react-native-ble-lite/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/react-native-ble-lite.svg)](https://www.npmjs.com/package/react-native-ble-lite)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](./LICENSE)
[![React Native New Architecture](https://img.shields.io/badge/React%20Native-New%20Architecture-61dafb.svg)](https://reactnative.dev/architecture/landing-page)

Lightweight React Native New Architecture **TurboModule** for **connectionless, authenticated, encrypted Bluetooth Low Energy (BLE) communication** over advertising and scanning. No GATT connection is ever initiated.

## Features

- **Cross-platform wire format (iOS ↔ Android, iOS ↔ iOS, Android ↔ Android)**: Fits inside a standard legacy BLE advertising PDU using a 16-bit Discovery Service UUID + 128-bit Data Frame UUID. No Manufacturer Data, Service Data, Local Name, or BLE 5 Extended Advertising required.
- **Dual framing paths**:
  - **Single-frame fast path (`0–3` bytes)**: Single BLE packet encrypted with **AES-256-CTR** and authenticated with a **64-bit HMAC-SHA256** tag (Encrypt-then-MAC).
  - **Multi-frame chunked path (`4–2048` bytes, or opt-in via `preferMultiFrame: true`)**: Full **AES-256-GCM** (128-bit tag, 96-bit nonce) with automatic native carousel advertising and bounded out-of-order reassembly.
- **Native cryptography, zero JS crypto dependencies**: HKDF-SHA256 key derivation, AES-256-GCM, AES-256-CTR, HMAC-SHA256, CSPRNG key generation, constant-time authentication, and key zeroization implemented natively in Kotlin (`javax.crypto`) and Swift (`CryptoKit` / `CommonCrypto`).
- **Simultaneous bidirectional exchange**: Independent advertiser and scanner with rotating ephemeral sender IDs, per-sender **RFC 6479 64-bit sliding anti-replay windows**, authentication-before-replay-mutation, and self-frame suppression.
- **Hermes-safe encoding helpers**: Built-in `encodeBase64`, `decodeBase64`, `encodeUtf8`, and `decodeUtf8` utilities with no reliance on `Buffer`, `TextEncoder`, or `TextDecoder`.
- **Strict TypeScript**: Full type definitions, runtime option validation, typed `BleLiteError` codes, and 100% unit test coverage on `src/`.

## Requirements

| Requirement    | Version / Notes                                        |
| -------------- | ------------------------------------------------------ |
| React Native   | New Architecture (TurboModules + Codegen) enabled      |
| Android        | `minSdkVersion 24` (Android 7.0+), `compileSdk 35`     |
| Android Kotlin | Kotlin `2.0.21` (configurable via `gradle.properties`) |
| iOS            | `min_ios_version_supported`, Swift `5.9`               |
| Node.js / pnpm | Node `22+`, pnpm `10+` (for development)               |

> This package is a pure React Native TurboModule and does **not** use Expo Modules.

## Installation

```sh
pnpm add react-native-ble-lite
# or
npm install react-native-ble-lite
# or
yarn add react-native-ble-lite
```

### iOS

Install CocoaPods dependencies:

```sh
cd ios && pod install
```

Add `NSBluetoothAlwaysUsageDescription` to your app's `Info.plist`:

```xml
<key>NSBluetoothAlwaysUsageDescription</key>
<string>Used for encrypted connectionless Bluetooth communication with nearby devices.</string>
```

> **iOS Background Advertising Limitation**: Apple CoreBluetooth moves advertised Service UUIDs into an opaque overflow area when an app is suspended in the background. Foreground iOS ↔ Android, foreground iOS ↔ iOS, and Android-advertising → iOS-scanning work seamlessly; background iOS advertising cannot transmit dynamic frame UUIDs to Android scanners due to iOS platform limits.

### Android

The library's `AndroidManifest.xml` automatically merges:

- `BLUETOOTH_SCAN` with `android:usesPermissionFlags="neverForLocation"` (Android 12+ / API 31+)
- `BLUETOOTH_ADVERTISE` (Android 12+ / API 31+)
- Legacy `BLUETOOTH`, `BLUETOOTH_ADMIN`, and `ACCESS_FINE_LOCATION` capped at `maxSdkVersion="30"` (Android 7–11)
- `<uses-feature android:name="android.hardware.bluetooth_le" android:required="false" />`

Request runtime permissions before calling `startScanning()` or `startBroadcast()`:

```ts
import { PermissionsAndroid, Platform } from 'react-native';

export async function requestBlePermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }

  if (Platform.Version >= 31) {
    const result = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
    ]);
    return (
      result[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN] ===
        PermissionsAndroid.RESULTS.GRANTED &&
      result[PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE] ===
        PermissionsAndroid.RESULTS.GRANTED
    );
  }

  const granted = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  );
  return granted === PermissionsAndroid.RESULTS.GRANTED;
}
```

## Quickstart

```ts
import {
  configure,
  decodeUtf8,
  destroy,
  encodeUtf8,
  generateKey,
  onBluetoothStateChanged,
  onBroadcastStateChanged,
  onError,
  onMessageReceived,
  startBroadcast,
  startScanning,
  stopBroadcast,
  stopScanning,
} from 'react-native-ble-lite';

// Provision a shared 32-byte key out-of-band (QR code, NFC, backend, etc.)
const psk = await generateKey();

await configure({
  psk,
  serviceUuid: 'B1E1',
});

const msgSub = onMessageReceived((message) => {
  console.log({
    senderId: message.senderId,
    sequence: message.sequence,
    mode: message.mode,
    frameCount: message.frameCount,
    rssi: message.rssi,
    text: decodeUtf8(message.payload),
  });
});

const btSub = onBluetoothStateChanged((state) => {
  console.log('Bluetooth state:', state);
});

const broadcastSub = onBroadcastStateChanged((event) => {
  console.log('Broadcast state:', event.broadcastId, event.state);
});

const errSub = onError((event) => {
  console.warn('BLE error:', event.code, event.message);
});

// Simultaneous scanning + broadcasting
await startScanning({ scanMode: 'low-latency' });
const handle = await startBroadcast(encodeUtf8('Hello over connectionless BLE!'), {
  frameIntervalMs: 150,
  repeatCount: 3,
});
console.log('Started broadcast:', handle);

// Stop radio activity when leaving the screen
await stopBroadcast();
await stopScanning();

// Cleanup listeners & zeroize in-memory keys when done
msgSub.remove();
btSub.remove();
broadcastSub.remove();
errSub.remove();
await destroy();
```

## API Reference

### Lifecycle & Radio Functions

| Function                            | Signature                                                                          | Description                                                                                          |
| ----------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `isAvailable()`                     | `() => boolean`                                                                    | Checks whether BLE hardware is available on this device.                                             |
| `getBluetoothState()`               | `() => Promise<BluetoothState>`                                                    | Returns current adapter/authorization state (`poweredOn`, `poweredOff`, `unauthorized`, etc.).       |
| `generateKey()`                     | `() => Promise<Uint8Array>`                                                        | Generates a 32-byte (256-bit) cryptographically secure pre-shared key using native CSPRNG.           |
| `configure(config)`                 | `(config: ChannelConfig) => Promise<void>`                                         | Configures or reconfigures the PSK, 16-bit Service UUID, reassembly timeout, and anti-replay window. |
| `rotateIdentity()`                  | `() => Promise<string>`                                                            | Rotates the ephemeral local sender ID and resets outbound sequence counters.                         |
| `clearReplayCache()`                | `() => Promise<void>`                                                              | Clears inbound anti-replay windows and incomplete multi-frame reassembly buffers.                    |
| `startBroadcast(payload, options?)` | `(payload: ReadonlyBytes, options?: BroadcastOptions) => Promise<BroadcastHandle>` | Encrypts, frames, and broadcasts a payload (0–2048 bytes) via BLE advertisements.                    |
| `stopBroadcast()`                   | `() => Promise<void>`                                                              | Stops any active BLE advertisement broadcast.                                                        |
| `startScanning(options?)`           | `(options?: ScanOptions) => Promise<void>`                                         | Starts scanning for encrypted BLE advertisements on the configured Service UUID.                     |
| `stopScanning()`                    | `() => Promise<void>`                                                              | Stops BLE scanning and discards incomplete reassembly buffers.                                       |
| `destroy()`                         | `() => Promise<void>`                                                              | Stops advertising and scanning, zeroizes in-memory keys, and releases native BLE resources.          |

### Event Subscriptions

Every subscription returns a `BleSubscription` (`{ remove: () => void }`).

| Function                            | Payload Type          | Description                                                                  |
| ----------------------------------- | --------------------- | ---------------------------------------------------------------------------- |
| `onMessageReceived(listener)`       | `SecureMessage`       | Fires for complete, authenticated, decrypted, non-replayed BLE messages.     |
| `onBluetoothStateChanged(listener)` | `BluetoothState`      | Fires when Bluetooth adapter or authorization state changes.                 |
| `onBroadcastStateChanged(listener)` | `BroadcastStateEvent` | Fires on broadcast transitions (`started`, `completed`, `stopped`, `error`). |
| `onError(listener)`                 | `ProtocolErrorEvent`  | Fires on non-fatal native scan or advertise errors.                          |

### Encoding Utilities

| Function              | Signature                          | Description                                               |
| --------------------- | ---------------------------------- | --------------------------------------------------------- |
| `encodeBase64(bytes)` | `(bytes: ReadonlyBytes) => string` | Encodes bytes to standard RFC 4648 Base64.                |
| `decodeBase64(str)`   | `(base64: string) => Uint8Array`   | Decodes RFC 4648 Base64 (throws `RangeError` if invalid). |
| `encodeUtf8(text)`    | `(text: string) => Uint8Array`     | Encodes a JS string to UTF-8 bytes without `TextEncoder`. |
| `decodeUtf8(bytes)`   | `(bytes: ReadonlyBytes) => string` | Decodes UTF-8 bytes to a JS string without `TextDecoder`. |

### Configuration Options & Defaults

#### `ChannelConfig`

| Option                | Type            | Range / Format            | Default  |
| --------------------- | --------------- | ------------------------- | -------- |
| `psk`                 | `ReadonlyBytes` | Exactly `32` bytes        | required |
| `serviceUuid`         | `string`        | 4 hex chars (16-bit UUID) | `'B1E1'` |
| `reassemblyTimeoutMs` | `number`        | `1000..120000` (int)      | `15000`  |
| `replayWindowSize`    | `number`        | `16..64` (int)            | `64`     |

#### `BroadcastOptions`

| Option             | Type           | Range / Values                     | Default    |
| ------------------ | -------------- | ---------------------------------- | ---------- |
| `frameIntervalMs`  | `number`       | `50..2000` (int)                   | `150`      |
| `repeatCount`      | `number`       | `0..20` (int, `0` = continuous)    | `3`        |
| `ttlMs`            | `number`       | `0..300000` (int, `0` = unlimited) | `30000`    |
| `txPowerLevel`     | `TxPowerLevel` | `'low' \| 'medium' \| 'high'`      | `'medium'` |
| `preferMultiFrame` | `boolean`      | `true \| false`                    | `false`    |

> `txPowerLevel` is used as a hint on Android and ignored on iOS.

#### `ScanOptions`

| Option     | Type       | Values                                       | Default         |
| ---------- | ---------- | -------------------------------------------- | --------------- |
| `scanMode` | `ScanMode` | `'low-power' \| 'balanced' \| 'low-latency'` | `'low-latency'` |

### Exported Constants

| Constant                         | Value    |
| -------------------------------- | -------- |
| `KEY_BYTE_LENGTH`                | `32`     |
| `SINGLE_FRAME_MAX_PAYLOAD_BYTES` | `3`      |
| `MAX_MESSAGE_BYTES`              | `2048`   |
| `DEFAULT_SERVICE_UUID`           | `'B1E1'` |
| `DEFAULT_REASSEMBLY_TIMEOUT_MS`  | `15000`  |
| `DEFAULT_REPLAY_WINDOW_SIZE`     | `64`     |
| `DEFAULT_FRAME_INTERVAL_MS`      | `150`    |
| `DEFAULT_REPEAT_COUNT`           | `3`      |
| `DEFAULT_TTL_MS`                 | `30000`  |

### Error Codes (`BleLiteError.code`)

`BLE_UNAVAILABLE` · `BLUETOOTH_OFF` · `PERMISSION_DENIED` · `NOT_CONFIGURED` · `INVALID_KEY` · `INVALID_SERVICE_UUID` · `INVALID_PAYLOAD` · `INVALID_OPTIONS` · `CRYPTO_ERROR` · `ADVERTISE_FAILED` · `SCAN_FAILED`

## Protocol & Security Overview

1. **Key derivation**: From the 32-byte out-of-band `psk` and configured 16-bit `serviceUuid` (salt `ble-lite-v1:<UUID>`), **HKDF-SHA256** derives:
   - `encKey` (32 bytes) — encryption key
   - `macKey` (32 bytes) — authentication key (single-frame path)
   - `chanId` (4 bytes) — domain-separating channel identifier
2. **Single-frame fast path (`0–3` bytes)**:
   - Fits in a single 16-byte (128-bit) BLE Service UUID.
   - Header (1B) + Sender ID (2B) + Sequence (2B) + AES-256-CTR ciphertext (3B) + HMAC-SHA256 truncated tag (8B).
   - Authenticated before updating the replay window.
3. **Multi-frame chunked path (`4–2048` bytes, or `preferMultiFrame: true`)**:
   - Encrypted with **AES-256-GCM** (12-byte nonce, 14-byte header, 16-byte auth tag).
   - Split into 12-byte data chunks (with 4-byte chunk headers) transmitted across a carousel of 16-byte Service UUID frames.
   - Out-of-order reassembly is bounded by `MAX_PARTIAL_BUFFERS = 32` and `reassemblyTimeoutMs`.
4. **Anti-replay & isolation**:
   - Per-sender **RFC 6479 64-bit sliding bitmap** (bounded to `MAX_REPLAY_SENDERS = 256`).
   - Raw frame deduplication (`RAW_DEDUP_WINDOW_MS = 500`, `MAX_RAW_DEDUP_ENTRIES = 128`).
   - Self-frame suppression prevents a device from decrypting its own advertisements.
   - Calling `configure()` with a new key or calling `destroy()` zeroizes derived key material in memory.

For reporting vulnerabilities, see [SECURITY.md](./SECURITY.md).

## Development & Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for local setup, commit conventions, and the cross-platform TurboModule checklist.

| Command                  | Description                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `pnpm run verify`        | Run `typecheck`, `lint`, `format:check`, `test:coverage`, and `build`                          |
| `pnpm run typecheck`     | Run TypeScript type checking (`tsc --noEmit`)                                                  |
| `pnpm run lint`          | Lint source and config files with Oxlint (strict, type-aware, warnings denied)                 |
| `pnpm run lint:fix`      | Auto-fix lint issues with Oxlint                                                               |
| `pnpm run format`        | Format all files with Oxfmt                                                                    |
| `pnpm run format:check`  | Check formatting with Oxfmt                                                                    |
| `pnpm run test`          | Run Jest unit tests                                                                            |
| `pnpm run test:coverage` | Run Jest unit tests with 100% coverage threshold                                               |
| `pnpm run build`         | Build CJS, ESM, TypeScript declarations, and Codegen artifacts with `react-native-builder-bob` |
| `pnpm run clean`         | Remove `lib`, `coverage`, and `android/build`                                                  |

## License

[ISC](./LICENSE) © 2026 Nucleus Erumagborie ([github.com/nucleuseru](https://github.com/nucleuseru))
