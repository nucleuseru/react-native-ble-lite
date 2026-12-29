package com.blelite

import android.Manifest
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.module.annotations.ReactModule

@ReactModule(name = BleLiteModule.NAME)
class BleLiteModule(private val reactContext: ReactApplicationContext) :
    NativeBleLiteSpec(reactContext) {

    private val protocol = BleLiteProtocol()
    private val radio = BleLiteRadio(
        protocol,
        object : BleLiteRadioListener {
            override fun onMessageDecoded(message: DecodedMessage) {
                emitDecodedMessage(message)
            }

            override fun onBroadcastState(
                broadcastId: String,
                state: String,
                errorCode: String?,
                errorMessage: String?,
            ) {
                emitBroadcastState(broadcastId, state, errorCode, errorMessage)
            }

            override fun onProtocolError(code: String, message: String) {
                emitProtocolError(code, message)
            }
        },
    )
    private var receiverRegistered = false

    private val bluetoothStateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != BluetoothAdapter.ACTION_STATE_CHANGED) return
            val map = Arguments.createMap().apply {
                putString("state", currentBluetoothState())
            }
            emitOnBluetoothStateChanged(map)
        }
    }

    init {
        registerStateReceiver()
    }

    override fun getName(): String = NAME

    override fun isAvailable(): Boolean {
        val hasBleFeature = reactContext.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)
        return hasBleFeature && getAdapter() != null
    }

    override fun getBluetoothState(promise: Promise) {
        promise.resolve(currentBluetoothState())
    }

    override fun generateKey(promise: Promise) {
        try {
            val key = BleLiteCrypto.generateKeyBytes()
            val encoded = Base64.encodeToString(key, Base64.NO_WRAP)
            key.fill(0)
            promise.resolve(encoded)
        } catch (e: RuntimeException) {
            promise.reject("CRYPTO_ERROR", e.message ?: "Failed to generate key.", e)
        }
    }

    override fun configure(config: ReadableMap, promise: Promise) {
        val pskBase64 = config.getString("pskBase64")
        val serviceUuid = config.getString("serviceUuid")?.trim()?.uppercase()
        if (pskBase64.isNullOrEmpty()) {
            promise.reject("INVALID_KEY", "Pre-shared key is required.")
            return
        }
        if (serviceUuid == null || !SERVICE_UUID_REGEX.matches(serviceUuid)) {
            promise.reject("INVALID_SERVICE_UUID", "serviceUuid must be 4 hexadecimal characters.")
            return
        }
        val psk = try {
            Base64.decode(pskBase64, Base64.DEFAULT)
        } catch (e: IllegalArgumentException) {
            promise.reject("INVALID_KEY", "Pre-shared key is not valid Base64.", e)
            return
        }
        if (psk.size != BleLiteCrypto.KEY_BYTE_LENGTH) {
            psk.fill(0)
            promise.reject("INVALID_KEY", "Pre-shared key must be exactly 32 bytes.")
            return
        }

        val reassemblyTimeoutMs = config.getDouble("reassemblyTimeoutMs").toLong()
        val replayWindowSize = config.getDouble("replayWindowSize").toInt()
        if (reassemblyTimeoutMs !in 1000L..120_000L || replayWindowSize !in 16..64) {
            psk.fill(0)
            promise.reject("INVALID_OPTIONS", "Invalid reassemblyTimeoutMs or replayWindowSize.")
            return
        }

        try {
            radio.shutdown()
            protocol.configure(psk, serviceUuid, reassemblyTimeoutMs, replayWindowSize)
            promise.resolve(null)
        } catch (e: RuntimeException) {
            promise.reject("CRYPTO_ERROR", e.message ?: "Failed to configure channel.", e)
        } finally {
            psk.fill(0)
        }
    }

    override fun rotateIdentity(promise: Promise) {
        if (!protocol.isConfigured()) {
            promise.reject("NOT_CONFIGURED", "Channel must be configured before rotating identity.")
            return
        }
        promise.resolve(protocol.rotateIdentity())
    }

    override fun clearReplayCache(promise: Promise) {
        protocol.clearReplayCache()
        promise.resolve(null)
    }

    override fun startBroadcast(payloadBase64: String, options: ReadableMap, promise: Promise) {
        val adapter = requireReadyAdapter(forAdvertising = true, promise = promise) ?: return
        val discoveryUuid = protocol.getDiscoveryUuid()
        if (discoveryUuid == null) {
            promise.reject("NOT_CONFIGURED", "Channel must be configured before broadcasting.")
            return
        }

        val payload = try {
            Base64.decode(payloadBase64, Base64.DEFAULT)
        } catch (e: IllegalArgumentException) {
            promise.reject("INVALID_PAYLOAD", "Payload is not valid Base64.", e)
            return
        }
        if (payload.size > BleLiteProtocol.MAX_MESSAGE_BYTES) {
            promise.reject("INVALID_PAYLOAD", "Payload exceeds maximum size.")
            return
        }

        val frameIntervalMs = options.getDouble("frameIntervalMs").toLong()
        val repeatCount = options.getDouble("repeatCount").toInt()
        val ttlMs = options.getDouble("ttlMs").toLong()
        val txPowerLevel = options.getString("txPowerLevel") ?: "medium"
        val preferMultiFrame = options.getBoolean("preferMultiFrame")

        try {
            val encoded = protocol.buildFrames(payload, preferMultiFrame)
            val broadcastId = radio.startBroadcast(
                adapter = adapter,
                discoveryUuid = discoveryUuid,
                frames = encoded.frames,
                frameIntervalMs = frameIntervalMs,
                repeatCount = repeatCount,
                ttlMs = ttlMs,
                txPowerLevel = txPowerLevel,
            )
            val result = Arguments.createMap().apply {
                putString("broadcastId", broadcastId)
                putInt("frameCount", encoded.frames.size)
                putString("mode", encoded.mode)
            }
            promise.resolve(result)
        } catch (e: IllegalStateException) {
            promise.reject("BLE_UNAVAILABLE", e.message ?: "BLE advertising unavailable.", e)
        } catch (e: RuntimeException) {
            promise.reject("ADVERTISE_FAILED", e.message ?: "Failed to start broadcast.", e)
        }
    }

    override fun stopBroadcast(promise: Promise) {
        radio.stopBroadcast()
        promise.resolve(null)
    }

    override fun startScanning(options: ReadableMap, promise: Promise) {
        val adapter = requireReadyAdapter(forAdvertising = false, promise = promise) ?: return
        val discoveryUuid = protocol.getDiscoveryUuid()
        if (discoveryUuid == null) {
            promise.reject("NOT_CONFIGURED", "Channel must be configured before scanning.")
            return
        }

        val scanMode = options.getString("scanMode") ?: "low-latency"
        try {
            radio.startScanning(adapter, discoveryUuid, scanMode)
            promise.resolve(null)
        } catch (e: IllegalStateException) {
            promise.reject("BLE_UNAVAILABLE", e.message ?: "BLE scanning unavailable.", e)
        } catch (e: RuntimeException) {
            promise.reject("SCAN_FAILED", e.message ?: "Failed to start scanning.", e)
        }
    }

    override fun stopScanning(promise: Promise) {
        radio.stopScanning()
        protocol.clearPartialMessages()
        promise.resolve(null)
    }

    override fun destroy(promise: Promise) {
        radio.shutdown()
        protocol.destroy()
        promise.resolve(null)
    }

    override fun invalidate() {
        unregisterStateReceiver()
        radio.destroy()
        protocol.destroy()
        super.invalidate()
    }

    private fun emitDecodedMessage(message: DecodedMessage) {
        val map = Arguments.createMap().apply {
            putString("payloadBase64", Base64.encodeToString(message.payload, Base64.NO_WRAP))
            putString("senderId", message.senderId)
            putDouble("sequence", message.sequence.toDouble())
            putInt("rssi", message.rssi)
            putDouble("receivedAt", message.receivedAtMs.toDouble())
            putString("mode", message.mode)
            putInt("frameCount", message.frameCount)
        }
        emitOnMessageReceived(map)
    }

    private fun emitBroadcastState(
        broadcastId: String,
        state: String,
        errorCode: String?,
        errorMessage: String?,
    ) {
        val map = Arguments.createMap().apply {
            putString("broadcastId", broadcastId)
            putString("state", state)
            if (errorCode != null) putString("errorCode", errorCode) else putNull("errorCode")
            if (errorMessage != null) putString("errorMessage", errorMessage) else putNull("errorMessage")
        }
        emitOnBroadcastStateChanged(map)
    }

    private fun emitProtocolError(code: String, message: String) {
        val map = Arguments.createMap().apply {
            putString("code", code)
            putString("message", message)
        }
        emitOnError(map)
    }

    private fun getAdapter(): BluetoothAdapter? {
        val manager = reactContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        return manager?.adapter
    }

    private fun currentBluetoothState(): String {
        if (!isAvailable()) return "unsupported"
        if (!hasAllRequiredPermissions()) return "unauthorized"
        val adapter = getAdapter() ?: return "unsupported"
        return when (adapter.state) {
            BluetoothAdapter.STATE_ON -> "poweredOn"
            BluetoothAdapter.STATE_OFF -> "poweredOff"
            BluetoothAdapter.STATE_TURNING_ON, BluetoothAdapter.STATE_TURNING_OFF -> "resetting"
            else -> "unknown"
        }
    }

    private fun requireReadyAdapter(forAdvertising: Boolean, promise: Promise): BluetoothAdapter? {
        if (!isAvailable()) {
            promise.reject("BLE_UNAVAILABLE", "Bluetooth Low Energy is unavailable on this device.")
            return null
        }
        if (!hasPermission(forAdvertising)) {
            promise.reject("PERMISSION_DENIED", "Required Bluetooth runtime permission is missing.")
            return null
        }
        val adapter = getAdapter()
        if (adapter == null) {
            promise.reject("BLE_UNAVAILABLE", "Bluetooth adapter is unavailable.")
            return null
        }
        if (!adapter.isEnabled) {
            promise.reject("BLUETOOTH_OFF", "Bluetooth adapter is powered off.")
            return null
        }
        return adapter
    }

    private fun hasPermission(forAdvertising: Boolean): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val permission = if (forAdvertising) {
                Manifest.permission.BLUETOOTH_ADVERTISE
            } else {
                Manifest.permission.BLUETOOTH_SCAN
            }
            reactContext.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED
        } else {
            if (forAdvertising) {
                true
            } else {
                reactContext.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) ==
                    PackageManager.PERMISSION_GRANTED
            }
        }
    }

    private fun hasAllRequiredPermissions(): Boolean {
        return hasPermission(forAdvertising = true) && hasPermission(forAdvertising = false)
    }

    private fun registerStateReceiver() {
        if (receiverRegistered) return
        val filter = IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            reactContext.registerReceiver(bluetoothStateReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            reactContext.registerReceiver(bluetoothStateReceiver, filter)
        }
        receiverRegistered = true
    }

    private fun unregisterStateReceiver() {
        if (!receiverRegistered) return
        try {
            reactContext.unregisterReceiver(bluetoothStateReceiver)
        } catch (_: IllegalArgumentException) {
            // Receiver already unregistered.
        }
        receiverRegistered = false
    }

    companion object {
        const val NAME = "BleLite"
        private val SERVICE_UUID_REGEX = Regex("^[0-9A-F]{4}$")
    }
}
