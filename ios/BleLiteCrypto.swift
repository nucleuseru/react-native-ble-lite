import CommonCrypto
import CryptoKit
import Foundation
import Security

enum BleLiteCryptoError: Error {
  case randomGenerationFailed
  case invalidKeyLength
  case invalidSaltLength
  case invalidPayloadLength
  case cipherFailure
}

final class ChannelKeys {
  var encKey: Data
  var macKey: Data
  var chanId: Data

  init(encKey: Data, macKey: Data, chanId: Data) {
    self.encKey = encKey
    self.macKey = macKey
    self.chanId = chanId
  }

  func zeroize() {
    if !encKey.isEmpty {
      encKey.resetBytes(in: 0..<encKey.count)
    }
    if !macKey.isEmpty {
      macKey.resetBytes(in: 0..<macKey.count)
    }
    if !chanId.isEmpty {
      chanId.resetBytes(in: 0..<chanId.count)
    }
  }
}

struct DecodedSingleFrame {
  let senderId16: UInt16
  let seq16: UInt16
  let payload: Data
}

struct DecodedMultiFrameEnvelope {
  let senderId: UInt32
  let sequence: UInt32
  let plaintext: Data
}

enum BleLiteCrypto {
  static let keyByteLength = 32
  static let frameBytes = 16
  static let singleFrameMaxPayload = 3
  static let singleFrameTagBytes = 8
  static let multiFrameNonceBytes = 12
  static let multiFrameHeaderBytes = 14
  static let multiFrameTagBytes = 16
  static let multiFrameOverheadBytes = multiFrameHeaderBytes + multiFrameTagBytes
  static let protocolVersion: UInt8 = 1

  private static let sfIvDomain = Data("ble-lite-v1-sf-iv".utf8)
  private static let sfMacDomain = Data("ble-lite-v1-sf-mac".utf8)
  private static let mfAadDomain = Data("ble-lite-v1-mf".utf8)
  private static let hkdfInfoEnc = Data("enc".utf8)
  private static let hkdfInfoMac = Data("mac".utf8)
  private static let hkdfInfoChan = Data("chan".utf8)

  static func randomBytes(_ count: Int) throws -> Data {
    var data = Data(count: count)
    let status = data.withUnsafeMutableBytes { rawBuffer -> OSStatus in
      guard let base = rawBuffer.baseAddress else { return errSecParam }
      return SecRandomCopyBytes(kSecRandomDefault, count, base)
    }
    guard status == errSecSuccess else {
      throw BleLiteCryptoError.randomGenerationFailed
    }
    return data
  }

  static func generateKeyBytes() throws -> Data {
    try randomBytes(keyByteLength)
  }

  static func sha256(_ parts: [Data]) -> Data {
    var hasher = SHA256()
    for part in parts {
      hasher.update(data: part)
    }
    return Data(hasher.finalize())
  }

  static func hmacSha256(key: Data, parts: [Data]) -> Data {
    var hmac = HMAC<SHA256>(key: SymmetricKey(data: key))
    for part in parts {
      hmac.update(data: part)
    }
    return Data(hmac.finalize())
  }

  static func deriveChannelKeys(psk: Data, serviceUuidUpper: String) throws -> ChannelKeys {
    guard psk.count == keyByteLength else {
      throw BleLiteCryptoError.invalidKeyLength
    }
    let salt = Data("ble-lite-v1:\(serviceUuidUpper)".utf8)
    var prk = hmacSha256(key: salt, parts: [psk])
    defer {
      if !prk.isEmpty {
        prk.resetBytes(in: 0..<prk.count)
      }
    }
    return ChannelKeys(
      encKey: hkdfExpand(prk: prk, info: hkdfInfoEnc, length: 32),
      macKey: hkdfExpand(prk: prk, info: hkdfInfoMac, length: 32),
      chanId: hkdfExpand(prk: prk, info: hkdfInfoChan, length: 4)
    )
  }

  static func encryptSingleFrame(
    keys: ChannelKeys,
    senderId16: UInt16,
    seq16: UInt16,
    payload: Data
  ) throws -> Data {
    guard payload.count <= singleFrameMaxPayload else {
      throw BleLiteCryptoError.invalidPayloadLength
    }
    let header = (protocolVersion << 4) | UInt8((payload.count & 0x03) << 2)
    let prefix5 = Data([
      header,
      UInt8((senderId16 >> 8) & 0xFF),
      UInt8(senderId16 & 0xFF),
      UInt8((seq16 >> 8) & 0xFF),
      UInt8(seq16 & 0xFF),
    ])
    let iv16 = Data(sha256([sfIvDomain, keys.chanId, prefix5]).prefix(16))

    var padded = Data(count: singleFrameMaxPayload)
    if !payload.isEmpty {
      padded.replaceSubrange(0..<payload.count, with: payload)
    }
    let ciphertext = try aes256Ctr(key: keys.encKey, iv16: iv16, input: padded)

    var prefix8 = Data(capacity: 8)
    prefix8.append(prefix5)
    prefix8.append(ciphertext)

    let tag8 = hmacSha256(key: keys.macKey, parts: [sfMacDomain, keys.chanId, prefix8])
      .prefix(singleFrameTagBytes)

    var frame = Data(capacity: frameBytes)
    frame.append(prefix8)
    frame.append(tag8)
    return frame
  }

  static func decryptSingleFrame(keys: ChannelKeys, frame rawFrame: Data) -> DecodedSingleFrame? {
    let frame = rawFrame.startIndex == 0 ? rawFrame : Data(rawFrame)
    guard frame.count == frameBytes else { return nil }
    let header = frame[0]
    let mode = (header >> 7) & 0x01
    let version = (header >> 4) & 0x07
    let payloadLen = Int((header >> 2) & 0x03)
    let reserved = header & 0x03
    guard mode == 0, version == protocolVersion, reserved == 0 else { return nil }

    let prefix8 = frame.subdata(in: 0..<8)
    let actualTag8 = frame.subdata(in: 8..<frameBytes)
    let expectedTag8 = Data(
      hmacSha256(key: keys.macKey, parts: [sfMacDomain, keys.chanId, prefix8])
        .prefix(singleFrameTagBytes)
    )
    guard constantTimeEquals(expectedTag8, actualTag8) else { return nil }

    let prefix5 = frame.subdata(in: 0..<5)
    let senderId16 = (UInt16(frame[1]) << 8) | UInt16(frame[2])
    let seq16 = (UInt16(frame[3]) << 8) | UInt16(frame[4])
    let iv16 = Data(sha256([sfIvDomain, keys.chanId, prefix5]).prefix(16))
    let ciphertext = frame.subdata(in: 5..<8)
    guard let decryptedPadded = try? aes256Ctr(key: keys.encKey, iv16: iv16, input: ciphertext) else {
      return nil
    }
    return DecodedSingleFrame(
      senderId16: senderId16,
      seq16: seq16,
      payload: decryptedPadded.subdata(in: 0..<payloadLen)
    )
  }

  static func encryptMultiFrameEnvelope(
    keys: ChannelKeys,
    senderId32: UInt32,
    seq32: UInt32,
    salt4: Data,
    plaintext: Data
  ) throws -> Data {
    guard salt4.count == 4 else {
      throw BleLiteCryptoError.invalidSaltLength
    }
    var nonce = Data(capacity: multiFrameNonceBytes)
    appendUInt32BE(&nonce, senderId32)
    appendUInt32BE(&nonce, seq32)
    nonce.append(salt4)

    let lenBytes = Data([
      UInt8((plaintext.count >> 8) & 0xFF),
      UInt8(plaintext.count & 0xFF),
    ])
    let aad = buildMultiFrameAad(chanId: keys.chanId, nonce: nonce, lenBytes: lenBytes)
    let gcmNonce = try AES.GCM.Nonce(data: nonce)
    let sealed = try AES.GCM.seal(
      plaintext,
      using: SymmetricKey(data: keys.encKey),
      nonce: gcmNonce,
      authenticating: aad
    )

    var envelope = Data(capacity: multiFrameOverheadBytes + plaintext.count)
    envelope.append(nonce)
    envelope.append(lenBytes)
    envelope.append(sealed.ciphertext)
    envelope.append(sealed.tag)
    return envelope
  }

  static func decryptMultiFrameEnvelope(
    keys: ChannelKeys,
    envelope rawEnvelope: Data,
    maxMessageBytes: Int
  ) -> DecodedMultiFrameEnvelope? {
    let envelope = rawEnvelope.startIndex == 0 ? rawEnvelope : Data(rawEnvelope)
    guard envelope.count >= multiFrameOverheadBytes else { return nil }
    let nonce = envelope.subdata(in: 0..<multiFrameNonceBytes)
    let lenBytes = envelope.subdata(in: multiFrameNonceBytes..<multiFrameHeaderBytes)
    let plaintextLen = (Int(lenBytes[0]) << 8) | Int(lenBytes[1])
    guard plaintextLen <= maxMessageBytes else { return nil }
    guard envelope.count == multiFrameOverheadBytes + plaintextLen else { return nil }

    let ciphertextEnd = multiFrameHeaderBytes + plaintextLen
    let ciphertext = envelope.subdata(in: multiFrameHeaderBytes..<ciphertextEnd)
    let tag = envelope.subdata(in: ciphertextEnd..<envelope.count)
    let aad = buildMultiFrameAad(chanId: keys.chanId, nonce: nonce, lenBytes: lenBytes)

    guard
      let gcmNonce = try? AES.GCM.Nonce(data: nonce),
      let sealedBox = try? AES.GCM.SealedBox(nonce: gcmNonce, ciphertext: ciphertext, tag: tag),
      let plaintext = try? AES.GCM.open(
        sealedBox,
        using: SymmetricKey(data: keys.encKey),
        authenticating: aad
      )
    else {
      return nil
    }

    let senderId = readUInt32BE(nonce, offset: 0)
    let seq = readUInt32BE(nonce, offset: 4)
    return DecodedMultiFrameEnvelope(senderId: senderId, sequence: seq, plaintext: plaintext)
  }

  private static func buildMultiFrameAad(chanId: Data, nonce: Data, lenBytes: Data) -> Data {
    var aad = Data(capacity: mfAadDomain.count + chanId.count + nonce.count + lenBytes.count)
    aad.append(mfAadDomain)
    aad.append(chanId)
    aad.append(nonce)
    aad.append(lenBytes)
    return aad
  }

  private static func aes256Ctr(key: Data, iv16: Data, input: Data) throws -> Data {
    var cryptor: CCCryptorRef?
    let createStatus = key.withUnsafeBytes { keyBuf in
      iv16.withUnsafeBytes { ivBuf in
        CCCryptorCreateWithMode(
          CCOperation(kCCEncrypt),
          CCMode(kCCModeCTR),
          CCAlgorithm(kCCAlgorithmAES),
          CCPadding(ccNoPadding),
          ivBuf.baseAddress,
          keyBuf.baseAddress,
          key.count,
          nil,
          0,
          0,
          CCModeOptions(kCCModeOptionCTR_BE),
          &cryptor
        )
      }
    }
    guard createStatus == kCCSuccess, let activeCryptor = cryptor else {
      throw BleLiteCryptoError.cipherFailure
    }
    defer { _ = CCCryptorRelease(activeCryptor) }

    var output = Data(count: input.count)
    var moved = 0
    let updateStatus = input.withUnsafeBytes { inBuf in
      output.withUnsafeMutableBytes { outBuf in
        CCCryptorUpdate(
          activeCryptor,
          inBuf.baseAddress,
          input.count,
          outBuf.baseAddress,
          output.count,
          &moved
        )
      }
    }
    guard updateStatus == kCCSuccess, moved == input.count else {
      throw BleLiteCryptoError.cipherFailure
    }
    return output
  }

  private static func hkdfExpand(prk: Data, info: Data, length: Int) -> Data {
    var output = Data(capacity: length)
    var previous = Data()
    var counter: UInt8 = 1
    while output.count < length {
      let block = hmacSha256(key: prk, parts: [previous, info, Data([counter])])
      let remaining = length - output.count
      output.append(block.prefix(remaining))
      previous = block
      counter &+= 1
    }
    return output
  }

  private static func constantTimeEquals(_ lhs: Data, _ rhs: Data) -> Bool {
    guard lhs.count == rhs.count else { return false }
    var diff: UInt8 = 0
    for i in 0..<lhs.count {
      diff |= lhs[i] ^ rhs[i]
    }
    return diff == 0
  }

  private static func appendUInt32BE(_ data: inout Data, _ value: UInt32) {
    data.append(UInt8((value >> 24) & 0xFF))
    data.append(UInt8((value >> 16) & 0xFF))
    data.append(UInt8((value >> 8) & 0xFF))
    data.append(UInt8(value & 0xFF))
  }

  private static func readUInt32BE(_ data: Data, offset: Int) -> UInt32 {
    (UInt32(data[offset]) << 24)
      | (UInt32(data[offset + 1]) << 16)
      | (UInt32(data[offset + 2]) << 8)
      | UInt32(data[offset + 3])
  }
}
