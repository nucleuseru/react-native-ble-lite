import Foundation

struct EncodedTransmission {
  let frames: [Data]
  let mode: String
}

struct DecodedMessage {
  let payload: Data
  let senderId: String
  let sequence: UInt64
  let rssi: Int
  let receivedAtMs: Int64
  let mode: String
  let frameCount: Int
}

final class ReplayWindow {
  private let windowSize: UInt64
  private let mask: UInt64
  private var highestSeq: UInt64 = 0
  private var bitmap: UInt64 = 0

  init(windowSize: Int) {
    let clamped = max(16, min(64, windowSize))
    self.windowSize = UInt64(clamped)
    self.mask = clamped >= 64 ? UInt64.max : ((UInt64(1) << UInt64(clamped)) - 1)
  }

  func checkAndAccept(_ seq: UInt64) -> Bool {
    guard seq > 0 else { return false }
    if highestSeq == 0 {
      highestSeq = seq
      bitmap = 1
      return true
    }
    if seq > highestSeq {
      let shift = seq - highestSeq
      if shift >= windowSize {
        bitmap = 1
      } else {
        bitmap = ((bitmap << shift) | 1) & mask
      }
      highestSeq = seq
      return true
    }
    let diff = highestSeq - seq
    guard diff < windowSize else { return false }
    let bit = UInt64(1) << diff
    guard (bitmap & bit) == 0 else { return false }
    bitmap |= bit
    return true
  }
}

private final class PartialMessage {
  let totalChunks: Int
  var updatedAtMs: Int64
  var chunks: [Data?]
  var receivedCount: Int = 0

  init(totalChunks: Int, nowMs: Int64) {
    self.totalChunks = totalChunks
    self.updatedAtMs = nowMs
    self.chunks = Array(repeating: nil, count: totalChunks)
  }
}

final class BleLiteProtocol {
  static let maxMessageBytes = 2048
  static let chunkHeaderBytes = 4
  static let chunkDataBytes = 12
  static let maxChunks = 255
  static let minMultiFrameChunks = 3
  static let maxPartialBuffers = 32
  static let maxReplaySenders = 256
  static let maxRawDedupEntries = 128
  static let rawDedupWindowMs: Int64 = 500

  private var keys: ChannelKeys?
  private var serviceUuidUpper: String = "B1E1"
  private var reassemblyTimeoutMs: Int64 = 15_000
  private var replayWindowSize: Int = 64

  private var senderId16: UInt16 = 1
  private var senderId32: UInt32 = 1
  private var sfSeq16: UInt16 = 0
  private var mfSeq32: UInt32 = 0

  private var partialMessages: [Int: PartialMessage] = [:]
  private var partialOrder: [Int] = []
  private var replayWindows: [String: ReplayWindow] = [:]
  private var replayOrder: [String] = []
  private var recentFrames: [Data: Int64] = [:]
  private var recentOrder: [Data] = []
  private var localFrames: Set<Data> = []

  var isConfigured: Bool {
    keys != nil
  }

  var activeServiceUuidUpper: String? {
    keys == nil ? nil : serviceUuidUpper
  }

  func configure(
    psk: Data,
    serviceUuidUpper: String,
    reassemblyTimeoutMs: Int64,
    replayWindowSize: Int
  ) throws {
    let derived = try BleLiteCrypto.deriveChannelKeys(psk: psk, serviceUuidUpper: serviceUuidUpper)
    keys?.zeroize()
    keys = derived
    self.serviceUuidUpper = serviceUuidUpper
    self.reassemblyTimeoutMs = reassemblyTimeoutMs
    self.replayWindowSize = replayWindowSize
    clearAllCaches()
    _ = try rotateIdentityInternal()
  }

  func rotateIdentity() throws -> String {
    guard keys != nil else {
      throw NSError(domain: "BleLite", code: 1, userInfo: [NSLocalizedDescriptionKey: "NOT_CONFIGURED"])
    }
    return try rotateIdentityInternal()
  }

  func clearPartialMessages() {
    partialMessages.removeAll()
    partialOrder.removeAll()
  }

  func clearReplayCache() {
    clearPartialMessages()
    replayWindows.removeAll()
    replayOrder.removeAll()
    recentFrames.removeAll()
    recentOrder.removeAll()
  }

  func setLocalFrames(_ frames: [Data]) {
    localFrames = Set(frames)
  }

  func clearLocalFrames() {
    localFrames.removeAll()
  }

  func destroy() {
    keys?.zeroize()
    keys = nil
    clearAllCaches()
  }

  func buildFrames(payload: Data, preferMultiFrame: Bool) throws -> EncodedTransmission {
    guard let activeKeys = keys else {
      throw NSError(domain: "BleLite", code: 1, userInfo: [NSLocalizedDescriptionKey: "NOT_CONFIGURED"])
    }
    guard payload.count <= Self.maxMessageBytes else {
      throw BleLiteCryptoError.invalidPayloadLength
    }

    if !preferMultiFrame && payload.count <= BleLiteCrypto.singleFrameMaxPayload {
      if sfSeq16 == UInt16.max {
        senderId16 = try nextNonZeroUInt16()
        sfSeq16 = 0
      }
      sfSeq16 &+= 1
      let frame = try BleLiteCrypto.encryptSingleFrame(
        keys: activeKeys,
        senderId16: senderId16,
        seq16: sfSeq16,
        payload: payload
      )
      return EncodedTransmission(frames: [frame], mode: "single-frame")
    }

    if mfSeq32 == UInt32.max {
      senderId32 = try nextNonZeroUInt32()
      mfSeq32 = 0
    }
    mfSeq32 &+= 1
    let salt4 = try BleLiteCrypto.randomBytes(4)
    let envelope = try BleLiteCrypto.encryptMultiFrameEnvelope(
      keys: activeKeys,
      senderId32: senderId32,
      seq32: mfSeq32,
      salt4: salt4,
      plaintext: payload
    )
    return EncodedTransmission(frames: chunkEnvelope(envelope), mode: "multi-frame")
  }

  func processIncomingFrame(_ rawFrame: Data, rssi: Int, nowMs: Int64) -> DecodedMessage? {
    let frame = rawFrame.startIndex == 0 ? rawFrame : Data(rawFrame)
    guard let activeKeys = keys, frame.count == BleLiteCrypto.frameBytes else { return nil }
    guard !localFrames.contains(frame) else { return nil }

    if let lastSeen = recentFrames[frame], (nowMs - lastSeen) < Self.rawDedupWindowMs {
      return nil
    }
    recordRecentFrame(frame, nowMs: nowMs)

    let header = frame[0]
    let mode = (header >> 7) & 0x01
    let version = (header >> 4) & 0x07
    guard version == BleLiteCrypto.protocolVersion else { return nil }

    if mode == 0 {
      return processSingleFrame(activeKeys: activeKeys, frame: frame, rssi: rssi, nowMs: nowMs)
    }
    return processMultiFrameChunk(activeKeys: activeKeys, frame: frame, rssi: rssi, nowMs: nowMs)
  }

  private func processSingleFrame(
    activeKeys: ChannelKeys,
    frame: Data,
    rssi: Int,
    nowMs: Int64
  ) -> DecodedMessage? {
    guard let decoded = BleLiteCrypto.decryptSingleFrame(keys: activeKeys, frame: frame) else {
      return nil
    }
    let senderHex = String(format: "%04X", decoded.senderId16)
    guard checkAndAcceptReplay(senderKey: "sf:\(senderHex)", seq: UInt64(decoded.seq16)) else {
      return nil
    }
    return DecodedMessage(
      payload: decoded.payload,
      senderId: senderHex,
      sequence: UInt64(decoded.seq16),
      rssi: rssi,
      receivedAtMs: nowMs,
      mode: "single-frame",
      frameCount: 1
    )
  }

  private func processMultiFrameChunk(
    activeKeys: ChannelKeys,
    frame: Data,
    rssi: Int,
    nowMs: Int64
  ) -> DecodedMessage? {
    pruneExpiredPartials(nowMs: nowMs)

    let msgTag12 = (Int(frame[0] & 0x0F) << 8) | Int(frame[1])
    let chunkIndex = Int(frame[2])
    let totalChunks = Int(frame[3])
    guard totalChunks >= Self.minMultiFrameChunks, chunkIndex < totalChunks else { return nil }

    let bufferKey = (msgTag12 << 8) | totalChunks
    let partial: PartialMessage
    if let existing = partialMessages[bufferKey] {
      partial = existing
      touchOrder(&partialOrder, key: bufferKey)
    } else {
      if partialMessages.count >= Self.maxPartialBuffers, let eldest = partialOrder.first {
        partialOrder.removeFirst()
        partialMessages.removeValue(forKey: eldest)
      }
      partial = PartialMessage(totalChunks: totalChunks, nowMs: nowMs)
      partialMessages[bufferKey] = partial
      partialOrder.append(bufferKey)
    }
    partial.updatedAtMs = nowMs

    if partial.chunks[chunkIndex] == nil {
      partial.chunks[chunkIndex] = frame.subdata(in: Self.chunkHeaderBytes..<BleLiteCrypto.frameBytes)
      partial.receivedCount += 1
    }
    guard partial.receivedCount == totalChunks else { return nil }

    partialMessages.removeValue(forKey: bufferKey)
    partialOrder.removeAll { $0 == bufferKey }

    var reassembled = Data(capacity: totalChunks * Self.chunkDataBytes)
    for chunk in partial.chunks {
      guard let data = chunk else { return nil }
      reassembled.append(data)
    }
    guard reassembled.count >= BleLiteCrypto.multiFrameOverheadBytes else { return nil }

    let plaintextLen = (Int(reassembled[12]) << 8) | Int(reassembled[13])
    guard plaintextLen <= Self.maxMessageBytes else { return nil }

    let expectedEnvelopeLen = BleLiteCrypto.multiFrameOverheadBytes + plaintextLen
    let expectedChunks = (expectedEnvelopeLen + Self.chunkDataBytes - 1) / Self.chunkDataBytes
    guard expectedChunks == totalChunks, expectedEnvelopeLen <= reassembled.count else { return nil }

    let envelope = reassembled.subdata(in: 0..<expectedEnvelopeLen)
    guard
      let decoded = BleLiteCrypto.decryptMultiFrameEnvelope(
        keys: activeKeys,
        envelope: envelope,
        maxMessageBytes: Self.maxMessageBytes
      )
    else {
      return nil
    }

    let senderHex = String(format: "%08X", decoded.senderId)
    guard checkAndAcceptReplay(senderKey: "mf:\(senderHex)", seq: UInt64(decoded.sequence)) else {
      return nil
    }
    return DecodedMessage(
      payload: decoded.plaintext,
      senderId: senderHex,
      sequence: UInt64(decoded.sequence),
      rssi: rssi,
      receivedAtMs: nowMs,
      mode: "multi-frame",
      frameCount: totalChunks
    )
  }

  private func chunkEnvelope(_ envelope: Data) -> [Data] {
    let totalChunks = (envelope.count + Self.chunkDataBytes - 1) / Self.chunkDataBytes
    let hash = BleLiteCrypto.sha256([envelope])
    let msgTag12 = (Int(hash[0]) << 4) | (Int(hash[1] & 0xF0) >> 4)
    let byte0 = UInt8((1 << 7) | (Int(BleLiteCrypto.protocolVersion) << 4) | ((msgTag12 >> 8) & 0x0F))
    let byte1 = UInt8(msgTag12 & 0xFF)

    var frames: [Data] = []
    frames.reserveCapacity(totalChunks)
    for i in 0..<totalChunks {
      var frame = Data(count: BleLiteCrypto.frameBytes)
      frame[0] = byte0
      frame[1] = byte1
      frame[2] = UInt8(i)
      frame[3] = UInt8(totalChunks)
      let start = i * Self.chunkDataBytes
      let end = min(start + Self.chunkDataBytes, envelope.count)
      frame.replaceSubrange(Self.chunkHeaderBytes..<(Self.chunkHeaderBytes + (end - start)), with: envelope[start..<end])
      frames.append(frame)
    }
    return frames
  }

  private func checkAndAcceptReplay(senderKey: String, seq: UInt64) -> Bool {
    let window: ReplayWindow
    if let existing = replayWindows[senderKey] {
      window = existing
      touchOrder(&replayOrder, key: senderKey)
    } else {
      if replayWindows.count >= Self.maxReplaySenders, let eldest = replayOrder.first {
        replayOrder.removeFirst()
        replayWindows.removeValue(forKey: eldest)
      }
      window = ReplayWindow(windowSize: replayWindowSize)
      replayWindows[senderKey] = window
      replayOrder.append(senderKey)
    }
    return window.checkAndAccept(seq)
  }

  private func pruneExpiredPartials(nowMs: Int64) {
    let expired = partialMessages.filter { nowMs - $0.value.updatedAtMs > reassemblyTimeoutMs }.map(\.key)
    for key in expired {
      partialMessages.removeValue(forKey: key)
      partialOrder.removeAll { $0 == key }
    }
  }

  private func recordRecentFrame(_ frame: Data, nowMs: Int64) {
    if recentFrames[frame] == nil {
      if recentFrames.count >= Self.maxRawDedupEntries, let eldest = recentOrder.first {
        recentOrder.removeFirst()
        recentFrames.removeValue(forKey: eldest)
      }
      recentOrder.append(frame)
    }
    recentFrames[frame] = nowMs
  }

  private func clearAllCaches() {
    clearReplayCache()
    localFrames.removeAll()
  }

  private func rotateIdentityInternal() throws -> String {
    senderId16 = try nextNonZeroUInt16()
    senderId32 = try nextNonZeroUInt32()
    sfSeq16 = 0
    mfSeq32 = 0
    return String(format: "%08X", senderId32)
  }

  private func nextNonZeroUInt16() throws -> UInt16 {
    while true {
      let bytes = try BleLiteCrypto.randomBytes(2)
      let value = (UInt16(bytes[0]) << 8) | UInt16(bytes[1])
      if value != 0 { return value }
    }
  }

  private func nextNonZeroUInt32() throws -> UInt32 {
    while true {
      let bytes = try BleLiteCrypto.randomBytes(4)
      let value =
        (UInt32(bytes[0]) << 24)
        | (UInt32(bytes[1]) << 16)
        | (UInt32(bytes[2]) << 8)
        | UInt32(bytes[3])
      if value != 0 { return value }
    }
  }

  private func touchOrder<T: Equatable>(_ order: inout [T], key: T) {
    if let idx = order.firstIndex(of: key) {
      order.remove(at: idx)
    }
    order.append(key)
  }
}
