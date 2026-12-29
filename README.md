# react-native-ble-lite

Lightweight React Native New Architecture **TurboModule** for **connectionless, authenticated, encrypted BLE communication** over advertising and scanning (no GATT connection is ever initiated).

## Features

- **Cross-platform wire format (iOS ↔ Android, iOS ↔ iOS, Android ↔ Android)**: Fits inside a standard 25/31-byte legacy BLE advertising PDU using a 16-bit Discovery Service UUID + 128-bit Data Frame UUID (no Manufacturer Data, Service Data, Local Name, or BLE 5 Extended Advertising required).
- **Dual framing paths**:
  - **Single-frame fast path** (`0–3` bytes): Single BLE packet using AES-256-CTR + 64-bit HMAC-SHA256 (Encrypt-then-MAC).
  - **Multi-frame chunked path** (`4–2048` bytes, or opt-in via `preferMultiFrame: true`): Full AES-256-GCM (128-bit tag, 96-bit nonce) with automatic native carousel advertising and bounded out-of-order reassembly.
- **Native cryptography, zero JS crypto dependencies**: HKDF-SHA256 key derivation, AES-256-GCM, AES-256-CTR, HMAC-SHA256, CSPRNG key generation, constant-time authentication, and key zeroization in Kotlin (`javax.crypto`) and Swift (`CryptoKit` / `CommonCrypto`).
- **Simultaneous bidirectional exchange**: Independent advertiser and scanner with rotating ephemeral sender IDs, per-sender **RFC 6479 64-bit sliding anti-replay windows**, authentication-before-replay-mutation, and self-frame suppression.

## Setup

### iOS (`Info.plist`)

Add `NSBluetoothAlwaysUsageDescription` to your app's `Info.plist`:

```xml
<key>NSBluetoothAlwaysUsageDescription</key>
<string>Used for encrypted connectionless Bluetooth communication with nearby devices.</string>
```

> **iOS Background Advertising Note**: Apple CoreBluetooth moves advertised Service UUIDs into an opaque overflow area when an app is suspended in the background. Foreground iOS ↔ Android, foreground iOS ↔ iOS, and Android-advertising → iOS-scanning work seamlessly; background iOS advertising cannot transmit dynamic frame UUIDs to Android scanners due to iOS platform limits.

### Android

The library's `AndroidManifest.xml` declares `BLUETOOTH_SCAN` (`usesPermissionFlags="neverForLocation"`), `BLUETOOTH_ADVERTISE`, and API ≤ 30 legacy permissions. Request runtime permissions (`BLUETOOTH_SCAN` and `BLUETOOTH_ADVERTISE` on Android 12+, or `ACCESS_FINE_LOCATION` on Android 7–11) before calling `startScanning()` or `startBroadcast()`.

## Quickstart

```ts
import {
  configure,
  decodeUtf8,
  destroy,
  encodeUtf8,
  generateKey,
  onMessageReceived,
  startBroadcast,
  startScanning,
} from 'react-native-ble-lite';

// Provision a shared 32-byte key out-of-band (QR code, NFC, backend, etc.)
const psk = await generateKey();

await configure({
  psk,
  serviceUuid: 'B1E1',
});

const sub = onMessageReceived((msg) => {
  console.log(msg.senderId, msg.sequence, msg.mode, decodeUtf8(msg.payload));
});

// Simultaneous scanning + broadcasting
await startScanning({ scanMode: 'low-latency' });
await startBroadcast(encodeUtf8('Hello over connectionless BLE!'), {
  frameIntervalMs: 150,
  repeatCount: 3,
});

// Cleanup & zeroize keys when done
sub.remove();
await destroy();
```

## Scripts

| Command                  | Description                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `pnpm run build`         | Build CJS, ESM, TypeScript declarations, and Codegen artifacts with `react-native-builder-bob` |
| `pnpm run typecheck`     | Run TypeScript type checking (`tsc --noEmit`)                                                  |
| `pnpm run lint`          | Lint source and config files with Oxlint (strict, type-aware)                                  |
| `pnpm run format:check`  | Check formatting with Oxfmt                                                                    |
| `pnpm run test:coverage` | Run Jest unit tests with 100% coverage threshold                                               |
| `pnpm run verify`        | Run `typecheck`, `lint`, `format:check`, `test:coverage`, and `build`                          |

## License

ISC
