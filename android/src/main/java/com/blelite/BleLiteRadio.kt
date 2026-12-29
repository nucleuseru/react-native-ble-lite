package com.blelite

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.BluetoothLeAdvertiser
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.os.ParcelUuid
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

internal interface BleLiteRadioListener {
    fun onMessageDecoded(message: DecodedMessage)
    fun onBroadcastState(broadcastId: String, state: String, errorCode: String?, errorMessage: String?)
    fun onProtocolError(code: String, message: String)
}

@SuppressLint("MissingPermission")
internal class BleLiteRadio(
    private val protocol: BleLiteProtocol,
    private val listener: BleLiteRadioListener,
) {
    private val scheduler = Executors.newSingleThreadScheduledExecutor { runnable ->
        Thread(runnable, "BleLiteRadio").apply { isDaemon = true }
    }
    private val broadcastCounter = AtomicInteger(0)

    private var advertiser: BluetoothLeAdvertiser? = null
    private var activeAdvertiseCallback: AdvertiseCallback? = null
    private var activeBroadcastId: String? = null
    private var carouselTask: ScheduledFuture<*>? = null
    private var ttlTask: ScheduledFuture<*>? = null

    private var scanner: BluetoothLeScanner? = null
    private var activeScanCallback: ScanCallback? = null
    private var activeDiscoveryUuid: UUID? = null

    fun startBroadcast(
        adapter: BluetoothAdapter,
        discoveryUuid: UUID,
        frames: List<ByteArray>,
        frameIntervalMs: Long,
        repeatCount: Int,
        ttlMs: Long,
        txPowerLevel: String,
    ): String {
        val bleAdvertiser = adapter.bluetoothLeAdvertiser
            ?: throw IllegalStateException("BLE advertising is not supported on this device.")

        val broadcastId = "bc-${broadcastCounter.incrementAndGet()}"
        val settings = AdvertiseSettings.Builder()
            .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
            .setConnectable(false)
            .setTimeout(0)
            .setTxPowerLevel(mapTxPower(txPowerLevel))
            .build()

        scheduler.execute {
            stopBroadcastLocked(emitStopped = true)
            advertiser = bleAdvertiser
            activeBroadcastId = broadcastId
            protocol.setLocalFrames(frames)

            val discoveryParcel = ParcelUuid(discoveryUuid)
            var startedEmitted = false

            fun advertiseFrame(frame: ByteArray) {
                stopCurrentAdLocked()
                val frameUuid = BleLiteProtocol.frameBytesToUuid(frame)
                val data = AdvertiseData.Builder()
                    .addServiceUuid(discoveryParcel)
                    .addServiceUuid(ParcelUuid(frameUuid))
                    .setIncludeDeviceName(false)
                    .setIncludeTxPowerLevel(false)
                    .build()

                val callback = object : AdvertiseCallback() {
                    override fun onStartSuccess(settingsInEffect: AdvertiseSettings?) {
                        if (!startedEmitted) {
                            startedEmitted = true
                            listener.onBroadcastState(broadcastId, "started", null, null)
                        }
                    }

                    override fun onStartFailure(errorCode: Int) {
                        val msg = "Android AdvertiseCallback failed with error code $errorCode."
                        scheduler.execute {
                            if (activeBroadcastId == broadcastId) {
                                stopBroadcastLocked(emitStopped = false)
                                listener.onBroadcastState(broadcastId, "error", "ADVERTISE_FAILED", msg)
                                listener.onProtocolError("ADVERTISE_FAILED", msg)
                            }
                        }
                    }
                }

                activeAdvertiseCallback = callback
                try {
                    bleAdvertiser.startAdvertising(settings, data, callback)
                } catch (e: RuntimeException) {
                    val msg = e.message ?: "Failed to start BLE advertising."
                    stopBroadcastLocked(emitStopped = false)
                    listener.onBroadcastState(broadcastId, "error", "ADVERTISE_FAILED", msg)
                    listener.onProtocolError("ADVERTISE_FAILED", msg)
                }
            }

            if (ttlMs > 0L) {
                ttlTask = scheduler.schedule({
                    if (activeBroadcastId == broadcastId) {
                        stopBroadcastLocked(emitStopped = false)
                        listener.onBroadcastState(broadcastId, "completed", null, null)
                    }
                }, ttlMs, TimeUnit.MILLISECONDS)
            }

            if (frames.size == 1) {
                advertiseFrame(frames[0])
                if (repeatCount > 0) {
                    val durationMs = frameIntervalMs * repeatCount
                    carouselTask = scheduler.schedule({
                        if (activeBroadcastId == broadcastId) {
                            stopBroadcastLocked(emitStopped = false)
                            listener.onBroadcastState(broadcastId, "completed", null, null)
                        }
                    }, durationMs, TimeUnit.MILLISECONDS)
                }
            } else {
                var tick = 0L
                val totalTicks = if (repeatCount > 0) frames.size.toLong() * repeatCount else Long.MAX_VALUE
                carouselTask = scheduler.scheduleAtFixedRate({
                    if (activeBroadcastId != broadcastId) return@scheduleAtFixedRate
                    if (tick >= totalTicks) {
                        stopBroadcastLocked(emitStopped = false)
                        listener.onBroadcastState(broadcastId, "completed", null, null)
                        return@scheduleAtFixedRate
                    }
                    val frameIndex = (tick % frames.size).toInt()
                    tick += 1L
                    advertiseFrame(frames[frameIndex])
                }, 0L, frameIntervalMs, TimeUnit.MILLISECONDS)
            }
        }

        return broadcastId
    }

    fun stopBroadcast() {
        scheduler.execute {
            stopBroadcastLocked(emitStopped = true)
        }
    }

    fun startScanning(adapter: BluetoothAdapter, discoveryUuid: UUID, scanMode: String) {
        val bleScanner = adapter.bluetoothLeScanner
            ?: throw IllegalStateException("BLE scanning is not supported on this device.")

        scheduler.execute {
            stopScanningLocked()
            scanner = bleScanner
            activeDiscoveryUuid = discoveryUuid

            val filter = ScanFilter.Builder()
                .setServiceUuid(ParcelUuid(discoveryUuid))
                .build()
            val settings = ScanSettings.Builder()
                .setScanMode(mapScanMode(scanMode))
                .setCallbackType(ScanSettings.CALLBACK_TYPE_ALL_MATCHES)
                .build()

            val callback = object : ScanCallback() {
                override fun onScanResult(callbackType: Int, result: ScanResult) {
                    handleScanResult(result)
                }

                override fun onBatchScanResults(results: MutableList<ScanResult>) {
                    for (result in results) {
                        handleScanResult(result)
                    }
                }

                override fun onScanFailed(errorCode: Int) {
                    listener.onProtocolError(
                        "SCAN_FAILED",
                        "Android ScanCallback failed with error code $errorCode.",
                    )
                }
            }

            activeScanCallback = callback
            try {
                bleScanner.startScan(listOf(filter), settings, callback)
            } catch (e: RuntimeException) {
                activeScanCallback = null
                listener.onProtocolError("SCAN_FAILED", e.message ?: "Failed to start BLE scan.")
            }
        }
    }

    fun stopScanning() {
        scheduler.execute {
            stopScanningLocked()
        }
    }

    fun shutdown() {
        scheduler.execute {
            stopBroadcastLocked(emitStopped = false)
            stopScanningLocked()
        }
    }

    fun destroy() {
        shutdown()
        scheduler.shutdown()
    }

    private fun handleScanResult(result: ScanResult) {
        val discoveryUuid = activeDiscoveryUuid ?: return
        val uuids = result.scanRecord?.serviceUuids ?: return
        val nowMs = System.currentTimeMillis()
        for (parcelUuid in uuids) {
            val uuid = parcelUuid.uuid
            if (uuid == discoveryUuid) continue
            val frameBytes = BleLiteProtocol.uuidToFrameBytes(uuid)
            val decoded = protocol.processIncomingFrame(frameBytes, result.rssi, nowMs)
            if (decoded != null) {
                listener.onMessageDecoded(decoded)
            }
        }
    }

    private fun stopCurrentAdLocked() {
        val callback = activeAdvertiseCallback ?: return
        activeAdvertiseCallback = null
        try {
            advertiser?.stopAdvertising(callback)
        } catch (_: RuntimeException) {
            // Adapter may already be powered off.
        }
    }

    private fun stopBroadcastLocked(emitStopped: Boolean) {
        carouselTask?.cancel(false)
        carouselTask = null
        ttlTask?.cancel(false)
        ttlTask = null
        stopCurrentAdLocked()
        protocol.clearLocalFrames()
        val prevId = activeBroadcastId
        activeBroadcastId = null
        if (emitStopped && prevId != null) {
            listener.onBroadcastState(prevId, "stopped", null, null)
        }
    }

    private fun stopScanningLocked() {
        val callback = activeScanCallback ?: return
        activeScanCallback = null
        activeDiscoveryUuid = null
        try {
            scanner?.stopScan(callback)
        } catch (_: RuntimeException) {
            // Adapter may already be powered off.
        }
    }

    private fun mapTxPower(level: String): Int = when (level) {
        "low" -> AdvertiseSettings.ADVERTISE_TX_POWER_LOW
        "high" -> AdvertiseSettings.ADVERTISE_TX_POWER_HIGH
        else -> AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM
    }

    private fun mapScanMode(mode: String): Int = when (mode) {
        "low-power" -> ScanSettings.SCAN_MODE_LOW_POWER
        "balanced" -> ScanSettings.SCAN_MODE_BALANCED
        else -> ScanSettings.SCAN_MODE_LOW_LATENCY
    }
}
