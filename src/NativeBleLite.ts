import { TurboModuleRegistry, type CodegenTypes, type TurboModule } from 'react-native';

export interface NativeChannelConfig {
  /** Base64-encoded 32-byte (256-bit) pre-shared key. */
  readonly pskBase64: string;
  /** 16-bit Service UUID as 4 uppercase hex characters (e.g. 'B1E1'). */
  readonly serviceUuid: string;
  /** Multi-frame partial reassembly timeout in milliseconds. */
  readonly reassemblyTimeoutMs: number;
  /** RFC 6479 sliding anti-replay window size (16..64). */
  readonly replayWindowSize: number;
}

export interface NativeBroadcastOptions {
  /** Milliseconds each frame is advertised before rotating. */
  readonly frameIntervalMs: number;
  /** Number of full frame-carousel cycles (0 = continuous until stopped). */
  readonly repeatCount: number;
  /** Maximum broadcast duration in milliseconds (0 = no timeout). */
  readonly ttlMs: number;
  /** Android TX power hint: 'low' | 'medium' | 'high'. Ignored on iOS. */
  readonly txPowerLevel: string;
  /** Force multi-frame AES-256-GCM even for 0..3 byte payloads. */
  readonly preferMultiFrame: boolean;
}

export interface NativeBroadcastResult {
  readonly broadcastId: string;
  readonly frameCount: number;
  readonly mode: string;
}

export interface NativeScanOptions {
  /** Android scan mode: 'low-power' | 'balanced' | 'low-latency'. */
  readonly scanMode: string;
}

export interface NativeSecureMessageEvent {
  readonly payloadBase64: string;
  readonly senderId: string;
  readonly sequence: number;
  readonly rssi: number;
  readonly receivedAt: number;
  readonly mode: string;
  readonly frameCount: number;
}

export interface NativeBluetoothStateEvent {
  readonly state: string;
}

export interface NativeBroadcastStateEvent {
  readonly broadcastId: string;
  readonly state: string;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
}

export interface NativeProtocolErrorEvent {
  readonly code: string;
  readonly message: string;
}

export interface Spec extends TurboModule {
  /** Returns whether Bluetooth Low Energy hardware is available on this device. */
  isAvailable(): boolean;

  /** Returns the current Bluetooth adapter and authorization state. */
  getBluetoothState(): Promise<string>;

  /** Generates a cryptographically secure 32-byte key encoded as Base64. */
  generateKey(): Promise<string>;

  /** Configures (or reconfigures) the secure BLE channel PSK and parameters. */
  configure(config: NativeChannelConfig): Promise<void>;

  /** Rotates the ephemeral local sender identity and resets outbound sequence counters. */
  rotateIdentity(): Promise<string>;

  /** Clears inbound anti-replay state and partial multi-frame reassembly buffers. */
  clearReplayCache(): Promise<void>;

  /** Encrypts, frames, and broadcasts a Base64-encoded payload via BLE advertising. */
  startBroadcast(
    payloadBase64: string,
    options: NativeBroadcastOptions,
  ): Promise<NativeBroadcastResult>;

  /** Stops any active BLE advertisement broadcast. */
  stopBroadcast(): Promise<void>;

  /** Starts scanning for encrypted BLE advertisements on the configured service UUID. */
  startScanning(options: NativeScanOptions): Promise<void>;

  /** Stops BLE scanning and discards incomplete reassembly buffers. */
  stopScanning(): Promise<void>;

  /** Stops advertising/scanning, zeroizes in-memory keys, and releases resources. */
  destroy(): Promise<void>;

  /** Emitted when a complete, authenticated, non-replayed message is received. */
  readonly onMessageReceived: CodegenTypes.EventEmitter<NativeSecureMessageEvent>;

  /** Emitted when Bluetooth adapter or permission state changes. */
  readonly onBluetoothStateChanged: CodegenTypes.EventEmitter<NativeBluetoothStateEvent>;

  /** Emitted when an active broadcast transitions state. */
  readonly onBroadcastStateChanged: CodegenTypes.EventEmitter<NativeBroadcastStateEvent>;

  /** Emitted on non-fatal native advertising or scanning errors. */
  readonly onError: CodegenTypes.EventEmitter<NativeProtocolErrorEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('BleLite');
