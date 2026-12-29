package com.blelite

import java.nio.ByteBuffer
import java.security.GeneralSecurityException
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

internal class ChannelKeys(
    val encKey: ByteArray,
    val macKey: ByteArray,
    val chanId: ByteArray,
) {
    fun zeroize() {
        encKey.fill(0)
        macKey.fill(0)
        chanId.fill(0)
    }
}

internal data class DecodedMultiFrameEnvelope(
    val senderId: Long,
    val sequence: Long,
    val plaintext: ByteArray,
)

internal object BleLiteCrypto {
    const val KEY_BYTE_LENGTH = 32
    const val FRAME_BYTES = 16
    const val SINGLE_FRAME_MAX_PAYLOAD = 3
    const val SINGLE_FRAME_TAG_BYTES = 8
    const val MULTI_FRAME_NONCE_BYTES = 12
    const val MULTI_FRAME_HEADER_BYTES = 14
    const val MULTI_FRAME_TAG_BYTES = 16
    const val MULTI_FRAME_OVERHEAD_BYTES = MULTI_FRAME_HEADER_BYTES + MULTI_FRAME_TAG_BYTES
    const val PROTOCOL_VERSION = 1

    private val SF_IV_DOMAIN = "ble-lite-v1-sf-iv".toByteArray(Charsets.UTF_8)
    private val SF_MAC_DOMAIN = "ble-lite-v1-sf-mac".toByteArray(Charsets.UTF_8)
    private val MF_AAD_DOMAIN = "ble-lite-v1-mf".toByteArray(Charsets.UTF_8)
    private val HKDF_INFO_ENC = "enc".toByteArray(Charsets.UTF_8)
    private val HKDF_INFO_MAC = "mac".toByteArray(Charsets.UTF_8)
    private val HKDF_INFO_CHAN = "chan".toByteArray(Charsets.UTF_8)

    private val secureRandom = SecureRandom()

    fun randomBytes(size: Int): ByteArray {
        val out = ByteArray(size)
        secureRandom.nextBytes(out)
        return out
    }

    fun generateKeyBytes(): ByteArray = randomBytes(KEY_BYTE_LENGTH)

    fun sha256(vararg parts: ByteArray): ByteArray {
        val digest = MessageDigest.getInstance("SHA-256")
        for (part in parts) {
            digest.update(part)
        }
        return digest.digest()
    }

    fun hmacSha256(key: ByteArray, vararg parts: ByteArray): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(key, "HmacSHA256"))
        for (part in parts) {
            mac.update(part)
        }
        return mac.doFinal()
    }

    fun deriveChannelKeys(psk: ByteArray, serviceUuidUpper: String): ChannelKeys {
        require(psk.size == KEY_BYTE_LENGTH) { "PSK must be $KEY_BYTE_LENGTH bytes." }
        val salt = "ble-lite-v1:$serviceUuidUpper".toByteArray(Charsets.UTF_8)
        val prk = hmacSha256(salt, psk)
        return try {
            ChannelKeys(
                encKey = hkdfExpand(prk, HKDF_INFO_ENC, 32),
                macKey = hkdfExpand(prk, HKDF_INFO_MAC, 32),
                chanId = hkdfExpand(prk, HKDF_INFO_CHAN, 4),
            )
        } finally {
            prk.fill(0)
        }
    }

    fun encryptSingleFrame(
        keys: ChannelKeys,
        senderId16: Int,
        seq16: Int,
        payload: ByteArray,
    ): ByteArray {
        require(payload.size <= SINGLE_FRAME_MAX_PAYLOAD) {
            "Single-frame payload exceeds $SINGLE_FRAME_MAX_PAYLOAD bytes."
        }
        val header = ((PROTOCOL_VERSION shl 4) or ((payload.size and 0x03) shl 2)).toByte()
        val prefix5 = byteArrayOf(
            header,
            ((senderId16 ushr 8) and 0xFF).toByte(),
            (senderId16 and 0xFF).toByte(),
            ((seq16 ushr 8) and 0xFF).toByte(),
            (seq16 and 0xFF).toByte(),
        )
        val iv16 = sha256(SF_IV_DOMAIN, keys.chanId, prefix5).copyOf(16)
        val padded = ByteArray(SINGLE_FRAME_MAX_PAYLOAD)
        payload.copyInto(padded)
        val ciphertext = aes256Ctr(keys.encKey, iv16, padded)

        val prefix8 = ByteArray(8)
        prefix5.copyInto(prefix8, 0)
        ciphertext.copyInto(prefix8, 5)

        val tag8 = hmacSha256(keys.macKey, SF_MAC_DOMAIN, keys.chanId, prefix8)
            .copyOf(SINGLE_FRAME_TAG_BYTES)

        val frame = ByteArray(FRAME_BYTES)
        prefix8.copyInto(frame, 0)
        tag8.copyInto(frame, 8)
        return frame
    }

    /**
     * Authenticates a 16-byte single-frame packet in constant time and decrypts it.
     * Returns null if malformed or authentication fails.
     */
    fun decryptSingleFrame(
        keys: ChannelKeys,
        frame: ByteArray,
    ): Triple<Int, Int, ByteArray>? {
        if (frame.size != FRAME_BYTES) return null
        val header = frame[0].toInt() and 0xFF
        val mode = (header ushr 7) and 0x01
        val version = (header ushr 4) and 0x07
        val payloadLen = (header ushr 2) and 0x03
        val reserved = header and 0x03
        if (mode != 0 || version != PROTOCOL_VERSION || reserved != 0) return null

        val prefix8 = frame.copyOfRange(0, 8)
        val actualTag8 = frame.copyOfRange(8, FRAME_BYTES)
        val expectedTag8 = hmacSha256(keys.macKey, SF_MAC_DOMAIN, keys.chanId, prefix8)
            .copyOf(SINGLE_FRAME_TAG_BYTES)

        if (!MessageDigest.isEqual(expectedTag8, actualTag8)) {
            return null
        }

        val prefix5 = frame.copyOfRange(0, 5)
        val senderId16 = ((frame[1].toInt() and 0xFF) shl 8) or (frame[2].toInt() and 0xFF)
        val seq16 = ((frame[3].toInt() and 0xFF) shl 8) or (frame[4].toInt() and 0xFF)
        val iv16 = sha256(SF_IV_DOMAIN, keys.chanId, prefix5).copyOf(16)
        val decryptedPadded = aes256Ctr(keys.encKey, iv16, frame.copyOfRange(5, 8))
        return Triple(senderId16, seq16, decryptedPadded.copyOf(payloadLen))
    }

    fun encryptMultiFrameEnvelope(
        keys: ChannelKeys,
        senderId32: Long,
        seq32: Long,
        salt4: ByteArray,
        plaintext: ByteArray,
    ): ByteArray {
        require(salt4.size == 4) { "Salt must be 4 bytes." }
        val nonce = ByteBuffer.allocate(MULTI_FRAME_NONCE_BYTES)
            .putInt(senderId32.toInt())
            .putInt(seq32.toInt())
            .put(salt4)
            .array()
        val lenBytes = byteArrayOf(
            ((plaintext.size ushr 8) and 0xFF).toByte(),
            (plaintext.size and 0xFF).toByte(),
        )
        val aad = buildMultiFrameAad(keys.chanId, nonce, lenBytes)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(
            Cipher.ENCRYPT_MODE,
            SecretKeySpec(keys.encKey, "AES"),
            GCMParameterSpec(MULTI_FRAME_TAG_BYTES * 8, nonce),
        )
        cipher.updateAAD(aad)
        val ciphertextAndTag = cipher.doFinal(plaintext)

        val envelope = ByteArray(MULTI_FRAME_HEADER_BYTES + ciphertextAndTag.size)
        nonce.copyInto(envelope, 0)
        lenBytes.copyInto(envelope, MULTI_FRAME_NONCE_BYTES)
        ciphertextAndTag.copyInto(envelope, MULTI_FRAME_HEADER_BYTES)
        return envelope
    }

    /**
     * Authenticates and decrypts a reassembled multi-frame AES-256-GCM envelope.
     * Returns null if malformed or tag verification fails.
     */
    fun decryptMultiFrameEnvelope(
        keys: ChannelKeys,
        envelope: ByteArray,
        maxMessageBytes: Int,
    ): DecodedMultiFrameEnvelope? {
        if (envelope.size < MULTI_FRAME_OVERHEAD_BYTES) return null

        val nonce = envelope.copyOfRange(0, MULTI_FRAME_NONCE_BYTES)
        val lenBytes = envelope.copyOfRange(MULTI_FRAME_NONCE_BYTES, MULTI_FRAME_HEADER_BYTES)
        val plaintextLen = ((lenBytes[0].toInt() and 0xFF) shl 8) or (lenBytes[1].toInt() and 0xFF)
        if (plaintextLen > maxMessageBytes) return null
        if (envelope.size != MULTI_FRAME_OVERHEAD_BYTES + plaintextLen) return null

        val ciphertextAndTag = envelope.copyOfRange(MULTI_FRAME_HEADER_BYTES, envelope.size)
        val aad = buildMultiFrameAad(keys.chanId, nonce, lenBytes)

        val plaintext = try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.DECRYPT_MODE,
                SecretKeySpec(keys.encKey, "AES"),
                GCMParameterSpec(MULTI_FRAME_TAG_BYTES * 8, nonce),
            )
            cipher.updateAAD(aad)
            cipher.doFinal(ciphertextAndTag)
        } catch (_: AEADBadTagException) {
            return null
        } catch (_: GeneralSecurityException) {
            return null
        }

        val buf = ByteBuffer.wrap(nonce)
        val senderId = buf.int.toLong() and 0xFFFFFFFFL
        val seq = buf.int.toLong() and 0xFFFFFFFFL
        return DecodedMultiFrameEnvelope(senderId, seq, plaintext)
    }

    private fun buildMultiFrameAad(
        chanId: ByteArray,
        nonce: ByteArray,
        lenBytes: ByteArray,
    ): ByteArray {
        val aad = ByteArray(MF_AAD_DOMAIN.size + chanId.size + nonce.size + lenBytes.size)
        var offset = 0
        MF_AAD_DOMAIN.copyInto(aad, offset)
        offset += MF_AAD_DOMAIN.size
        chanId.copyInto(aad, offset)
        offset += chanId.size
        nonce.copyInto(aad, offset)
        offset += nonce.size
        lenBytes.copyInto(aad, offset)
        return aad
    }

    private fun aes256Ctr(key: ByteArray, iv16: ByteArray, input: ByteArray): ByteArray {
        val cipher = Cipher.getInstance("AES/CTR/NoPadding")
        cipher.init(
            Cipher.ENCRYPT_MODE,
            SecretKeySpec(key, "AES"),
            IvParameterSpec(iv16),
        )
        return cipher.doFinal(input)
    }

    private fun hkdfExpand(prk: ByteArray, info: ByteArray, length: Int): ByteArray {
        val output = ByteArray(length)
        var t = ByteArray(0)
        var offset = 0
        var counter: Byte = 1
        while (offset < length) {
            t = hmacSha256(prk, t, info, byteArrayOf(counter))
            val copyLen = minOf(t.size, length - offset)
            t.copyInto(output, offset, 0, copyLen)
            offset += copyLen
            counter = (counter + 1).toByte()
        }
        return output
    }
}
