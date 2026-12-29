package com.blelite

import java.nio.ByteBuffer
import java.util.UUID

internal data class EncodedTransmission(
    val frames: List<ByteArray>,
    val mode: String,
)

internal data class DecodedMessage(
    val payload: ByteArray,
    val senderId: String,
    val sequence: Long,
    val rssi: Int,
    val receivedAtMs: Long,
    val mode: String,
    val frameCount: Int,
)

internal class ReplayWindow(private val windowSize: Int) {
    private val mask: Long = if (windowSize >= 64) -1L else (1L shl windowSize) - 1L
    private var highestSeq: Long = 0L
    private var bitmap: Long = 0L

    fun checkAndAccept(seq: Long): Boolean {
        if (seq <= 0L) return false
        if (highestSeq == 0L) {
            highestSeq = seq
            bitmap = 1L
            return true
        }
        if (seq > highestSeq) {
            val shift = seq - highestSeq
            bitmap = if (shift >= windowSize) {
                1L
            } else {
                ((bitmap shl shift.toInt()) or 1L) and mask
            }
            highestSeq = seq
            return true
        }
        val diff = highestSeq - seq
        if (diff >= windowSize) return false
        val bit = 1L shl diff.toInt()
        if ((bitmap and bit) != 0L) return false
        bitmap = bitmap or bit
        return true
    }
}

private class ByteArrayKey(private val bytes: ByteArray) {
    private val cachedHash: Int = bytes.contentHashCode()

    override fun equals(other: Any?): Boolean {
        return other is ByteArrayKey && bytes.contentEquals(other.bytes)
    }

    override fun hashCode(): Int = cachedHash
}

private class PartialMessage(
    val totalChunks: Int,
    var updatedAtMs: Long,
) {
    val chunks: Array<ByteArray?> = arrayOfNulls(totalChunks)
    var receivedCount: Int = 0
}

internal class BleLiteProtocol {
    companion object {
        const val MAX_MESSAGE_BYTES = 2048
        const val CHUNK_HEADER_BYTES = 4
        const val CHUNK_DATA_BYTES = 12
        const val MAX_CHUNKS = 255
        const val MIN_MULTI_FRAME_CHUNKS = 3
        const val MAX_PARTIAL_BUFFERS = 32
        const val MAX_REPLAY_SENDERS = 256
        const val MAX_RAW_DEDUP_ENTRIES = 128
        const val RAW_DEDUP_WINDOW_MS = 500L

        fun serviceUuid16ToUuid(shortHexUpper: String): UUID {
            return UUID.fromString("0000$shortHexUpper-0000-1000-8000-00805F9B34FB")
        }

        fun frameBytesToUuid(frame: ByteArray): UUID {
            require(frame.size == BleLiteCrypto.FRAME_BYTES) {
                "Frame must be ${BleLiteCrypto.FRAME_BYTES} bytes."
            }
            val buf = ByteBuffer.wrap(frame)
            return UUID(buf.long, buf.long)
        }

        fun uuidToFrameBytes(uuid: UUID): ByteArray {
            return ByteBuffer.allocate(BleLiteCrypto.FRAME_BYTES)
                .putLong(uuid.mostSignificantBits)
                .putLong(uuid.leastSignificantBits)
                .array()
        }
    }

    private val lock = Any()
    private var keys: ChannelKeys? = null
    private var serviceUuidUpper: String = "B1E1"
    private var reassemblyTimeoutMs: Long = 15_000L
    private var replayWindowSize: Int = 64

    private var senderId16: Int = nextNonZeroUint16()
    private var senderId32: Long = nextNonZeroUint32()
    private var sfSeq16: Int = 0
    private var mfSeq32: Long = 0L

    private val partialMessages = LinkedHashMap<Int, PartialMessage>(MAX_PARTIAL_BUFFERS, 0.75f, true)
    private val replayWindows = LinkedHashMap<String, ReplayWindow>(64, 0.75f, true)
    private val recentFrames = LinkedHashMap<ByteArrayKey, Long>(MAX_RAW_DEDUP_ENTRIES, 0.75f, false)
    private val localFrames = HashSet<ByteArrayKey>()

    fun isConfigured(): Boolean = synchronized(lock) { keys != null }

    fun getDiscoveryUuid(): UUID? = synchronized(lock) {
        if (keys == null) null else serviceUuid16ToUuid(serviceUuidUpper)
    }

    fun configure(
        psk: ByteArray,
        serviceUuidUpper: String,
        reassemblyTimeoutMs: Long,
        replayWindowSize: Int,
    ) {
        val derived = BleLiteCrypto.deriveChannelKeys(psk, serviceUuidUpper)
        synchronized(lock) {
            keys?.zeroize()
            keys = derived
            this.serviceUuidUpper = serviceUuidUpper
            this.reassemblyTimeoutMs = reassemblyTimeoutMs
            this.replayWindowSize = replayWindowSize
            partialMessages.clear()
            replayWindows.clear()
            recentFrames.clear()
            localFrames.clear()
            rotateIdentityLocked()
        }
    }

    fun rotateIdentity(): String = synchronized(lock) {
        check(keys != null) { "NOT_CONFIGURED" }
        rotateIdentityLocked()
    }

    fun clearPartialMessages() = synchronized(lock) {
        partialMessages.clear()
    }

    fun clearReplayCache() = synchronized(lock) {
        partialMessages.clear()
        replayWindows.clear()
        recentFrames.clear()
    }

    fun setLocalFrames(frames: List<ByteArray>) = synchronized(lock) {
        localFrames.clear()
        for (frame in frames) {
            localFrames.add(ByteArrayKey(frame.copyOf()))
        }
    }

    fun clearLocalFrames() = synchronized(lock) {
        localFrames.clear()
    }

    fun destroy() = synchronized(lock) {
        keys?.zeroize()
        keys = null
        partialMessages.clear()
        replayWindows.clear()
        recentFrames.clear()
        localFrames.clear()
    }

    fun buildFrames(payload: ByteArray, preferMultiFrame: Boolean): EncodedTransmission =
        synchronized(lock) {
            val activeKeys = keys ?: error("NOT_CONFIGURED")
            require(payload.size <= MAX_MESSAGE_BYTES) { "INVALID_PAYLOAD" }

            if (!preferMultiFrame && payload.size <= BleLiteCrypto.SINGLE_FRAME_MAX_PAYLOAD) {
                if (sfSeq16 >= 0xFFFF) {
                    senderId16 = nextNonZeroUint16()
                    sfSeq16 = 0
                }
                sfSeq16 += 1
                val frame = BleLiteCrypto.encryptSingleFrame(activeKeys, senderId16, sfSeq16, payload)
                return EncodedTransmission(listOf(frame), "single-frame")
            }

            if (mfSeq32 >= 0xFFFFFFFFL) {
                senderId32 = nextNonZeroUint32()
                mfSeq32 = 0L
            }
            mfSeq32 += 1L
            val salt4 = BleLiteCrypto.randomBytes(4)
            val envelope = BleLiteCrypto.encryptMultiFrameEnvelope(
                activeKeys,
                senderId32,
                mfSeq32,
                salt4,
                payload,
            )
            val frames = chunkEnvelope(envelope)
            return EncodedTransmission(frames, "multi-frame")
        }

    fun processIncomingFrame(frame: ByteArray, rssi: Int, nowMs: Long): DecodedMessage? =
        synchronized(lock) {
            val activeKeys = keys ?: return null
            if (frame.size != BleLiteCrypto.FRAME_BYTES) return null

            val frameKey = ByteArrayKey(frame)
            if (localFrames.contains(frameKey)) return null

            val lastSeen = recentFrames[frameKey]
            if (lastSeen != null && (nowMs - lastSeen) < RAW_DEDUP_WINDOW_MS) {
                return null
            }
            recordRecentFrameLocked(frameKey, nowMs)

            val header = frame[0].toInt() and 0xFF
            val mode = (header ushr 7) and 0x01
            val version = (header ushr 4) and 0x07
            if (version != BleLiteCrypto.PROTOCOL_VERSION) return null

            return if (mode == 0) {
                processSingleFrameLocked(activeKeys, frame, rssi, nowMs)
            } else {
                processMultiFrameChunkLocked(activeKeys, frame, rssi, nowMs)
            }
        }

    private fun processSingleFrameLocked(
        activeKeys: ChannelKeys,
        frame: ByteArray,
        rssi: Int,
        nowMs: Long,
    ): DecodedMessage? {
        val decoded = BleLiteCrypto.decryptSingleFrame(activeKeys, frame) ?: return null
        val (senderId16, seq16, payload) = decoded
        val senderHex = String.format("%04X", senderId16)
        if (!checkAndAcceptReplayLocked("sf:$senderHex", seq16.toLong())) {
            return null
        }
        return DecodedMessage(
            payload = payload,
            senderId = senderHex,
            sequence = seq16.toLong(),
            rssi = rssi,
            receivedAtMs = nowMs,
            mode = "single-frame",
            frameCount = 1,
        )
    }

    private fun processMultiFrameChunkLocked(
        activeKeys: ChannelKeys,
        frame: ByteArray,
        rssi: Int,
        nowMs: Long,
    ): DecodedMessage? {
        pruneExpiredPartialsLocked(nowMs)

        val msgTag12 = (((frame[0].toInt() and 0x0F) shl 8) or (frame[1].toInt() and 0xFF))
        val chunkIndex = frame[2].toInt() and 0xFF
        val totalChunks = frame[3].toInt() and 0xFF
        if (totalChunks < MIN_MULTI_FRAME_CHUNKS || chunkIndex >= totalChunks) return null

        val bufferKey = (msgTag12 shl 8) or totalChunks
        val partial = partialMessages.getOrPut(bufferKey) {
            if (partialMessages.size >= MAX_PARTIAL_BUFFERS) {
                val eldestKey = partialMessages.keys.firstOrNull()
                if (eldestKey != null) {
                    partialMessages.remove(eldestKey)
                }
            }
            PartialMessage(totalChunks, nowMs)
        }
        partial.updatedAtMs = nowMs

        if (partial.chunks[chunkIndex] == null) {
            partial.chunks[chunkIndex] = frame.copyOfRange(CHUNK_HEADER_BYTES, BleLiteCrypto.FRAME_BYTES)
            partial.receivedCount += 1
        }

        if (partial.receivedCount < totalChunks) return null
        partialMessages.remove(bufferKey)

        val reassembled = ByteArray(totalChunks * CHUNK_DATA_BYTES)
        for (i in 0 until totalChunks) {
            val chunk = partial.chunks[i] ?: return null
            chunk.copyInto(reassembled, i * CHUNK_DATA_BYTES)
        }

        if (reassembled.size < BleLiteCrypto.MULTI_FRAME_OVERHEAD_BYTES) return null
        val plaintextLen = ((reassembled[12].toInt() and 0xFF) shl 8) or (reassembled[13].toInt() and 0xFF)
        if (plaintextLen > MAX_MESSAGE_BYTES) return null

        val expectedEnvelopeLen = BleLiteCrypto.MULTI_FRAME_OVERHEAD_BYTES + plaintextLen
        val expectedChunks = (expectedEnvelopeLen + CHUNK_DATA_BYTES - 1) / CHUNK_DATA_BYTES
        if (expectedChunks != totalChunks || expectedEnvelopeLen > reassembled.size) return null

        val envelope = reassembled.copyOf(expectedEnvelopeLen)
        val decoded = BleLiteCrypto.decryptMultiFrameEnvelope(activeKeys, envelope, MAX_MESSAGE_BYTES)
            ?: return null

        val senderHex = String.format("%08X", decoded.senderId)
        if (!checkAndAcceptReplayLocked("mf:$senderHex", decoded.sequence)) {
            return null
        }

        return DecodedMessage(
            payload = decoded.plaintext,
            senderId = senderHex,
            sequence = decoded.sequence,
            rssi = rssi,
            receivedAtMs = nowMs,
            mode = "multi-frame",
            frameCount = totalChunks,
        )
    }

    private fun chunkEnvelope(envelope: ByteArray): List<ByteArray> {
        val totalChunks = (envelope.size + CHUNK_DATA_BYTES - 1) / CHUNK_DATA_BYTES
        require(totalChunks in MIN_MULTI_FRAME_CHUNKS..MAX_CHUNKS) {
            "Invalid chunk count: $totalChunks"
        }
        val hash = BleLiteCrypto.sha256(envelope)
        val msgTag12 = ((hash[0].toInt() and 0xFF) shl 4) or ((hash[1].toInt() and 0xF0) ushr 4)
        val byte0 = ((1 shl 7) or (BleLiteCrypto.PROTOCOL_VERSION shl 4) or ((msgTag12 ushr 8) and 0x0F)).toByte()
        val byte1 = (msgTag12 and 0xFF).toByte()

        val frames = ArrayList<ByteArray>(totalChunks)
        for (i in 0 until totalChunks) {
            val frame = ByteArray(BleLiteCrypto.FRAME_BYTES)
            frame[0] = byte0
            frame[1] = byte1
            frame[2] = (i and 0xFF).toByte()
            frame[3] = (totalChunks and 0xFF).toByte()
            val start = i * CHUNK_DATA_BYTES
            val copyLen = minOf(CHUNK_DATA_BYTES, envelope.size - start)
            envelope.copyInto(frame, CHUNK_HEADER_BYTES, start, start + copyLen)
            frames.add(frame)
        }
        return frames
    }

    private fun checkAndAcceptReplayLocked(senderKey: String, seq: Long): Boolean {
        val window = replayWindows.getOrPut(senderKey) {
            if (replayWindows.size >= MAX_REPLAY_SENDERS) {
                val eldestKey = replayWindows.keys.firstOrNull()
                if (eldestKey != null) {
                    replayWindows.remove(eldestKey)
                }
            }
            ReplayWindow(replayWindowSize)
        }
        return window.checkAndAccept(seq)
    }

    private fun pruneExpiredPartialsLocked(nowMs: Long) {
        val iterator = partialMessages.entries.iterator()
        while (iterator.hasNext()) {
            val entry = iterator.next()
            if (nowMs - entry.value.updatedAtMs > reassemblyTimeoutMs) {
                iterator.remove()
            }
        }
    }

    private fun recordRecentFrameLocked(frameKey: ByteArrayKey, nowMs: Long) {
        while (recentFrames.size >= MAX_RAW_DEDUP_ENTRIES) {
            val eldestKey = recentFrames.keys.firstOrNull() ?: break
            recentFrames.remove(eldestKey)
        }
        recentFrames[frameKey] = nowMs
    }

    private fun rotateIdentityLocked(): String {
        senderId16 = nextNonZeroUint16()
        senderId32 = nextNonZeroUint32()
        sfSeq16 = 0
        mfSeq32 = 0L
        return String.format("%08X", senderId32)
    }

    private fun nextNonZeroUint16(): Int {
        while (true) {
            val b = BleLiteCrypto.randomBytes(2)
            val v = ((b[0].toInt() and 0xFF) shl 8) or (b[1].toInt() and 0xFF)
            if (v != 0) return v
        }
    }

    private fun nextNonZeroUint32(): Long {
        while (true) {
            val b = BleLiteCrypto.randomBytes(4)
            val v = ByteBuffer.wrap(b).int.toLong() and 0xFFFFFFFFL
            if (v != 0L) return v
        }
    }
}
