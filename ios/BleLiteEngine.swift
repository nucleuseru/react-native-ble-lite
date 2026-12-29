import CoreBluetooth
import Foundation

@objc(BleLiteEngineDelegate)
public protocol BleLiteEngineDelegate: AnyObject {
  func bleLiteDidReceiveMessage(_ payload: NSDictionary)
  func bleLiteDidChangeBluetoothState(_ state: String)
  func bleLiteDidChangeBroadcastState(_ payload: NSDictionary)
  func bleLiteDidEmitError(_ code: String, message: String)
}

@objc(BleLiteEngine)
public final class BleLiteEngine: NSObject, CBCentralManagerDelegate, CBPeripheralManagerDelegate {
  @objc public weak var delegate: BleLiteEngineDelegate?

  private let queue = DispatchQueue(label: "com.blelite.ble")
  private let protocolEngine = BleLiteProtocol()

  private var centralManager: CBCentralManager?
  private var peripheralManager: CBPeripheralManager?

  private var broadcastCounter: Int = 0
  private var activeBroadcastId: String?
  private var carouselTimer: DispatchSourceTimer?
  private var ttlTimer: DispatchSourceTimer?
  private var pendingStartBroadcastId: String?

  private var activeDiscoveryUuid: CBUUID?
  private var isScanningActive = false
  private var lastReportedState: String?
  private var pendingStateResolvers: [(String) -> Void] = []
  private var pendingCentralReady: [(CBManagerState) -> Void] = []
  private var pendingPeripheralReady: [(CBManagerState) -> Void] = []

  @objc public func isAvailable() -> Bool {
    queue.sync {
      if let central = centralManager, central.state == .unsupported {
        return false
      }
      if let peripheral = peripheralManager, peripheral.state == .unsupported {
        return false
      }
      return true
    }
  }

  @objc public func getBluetoothState(completion: @escaping (String) -> Void) {
    queue.async {
      let central = self.ensureCentralManager()
      if central.state == .unknown {
        self.pendingStateResolvers.append(completion)
        return
      }
      completion(self.mapState(central.state))
    }
  }

  @objc public func generateKey(
    resolve: @escaping (String) -> Void,
    reject: @escaping (String, String) -> Void
  ) {
    queue.async {
      do {
        var key = try BleLiteCrypto.generateKeyBytes()
        let encoded = key.base64EncodedString()
        key.resetBytes(in: 0..<key.count)
        resolve(encoded)
      } catch {
        reject("CRYPTO_ERROR", "Failed to generate cryptographically secure key.")
      }
    }
  }

  @objc public func configure(
    pskBase64: String,
    serviceUuid: String,
    reassemblyTimeoutMs: Double,
    replayWindowSize: Double,
    resolve: @escaping () -> Void,
    reject: @escaping (String, String) -> Void
  ) {
    queue.async {
      let normalizedUuid = serviceUuid.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
      let uuidRegex = try? NSRegularExpression(pattern: "^[0-9A-F]{4}$")
      let range = NSRange(location: 0, length: normalizedUuid.utf16.count)
      guard uuidRegex?.firstMatch(in: normalizedUuid, options: [], range: range) != nil else {
        reject("INVALID_SERVICE_UUID", "serviceUuid must be 4 hexadecimal characters.")
        return
      }
      guard var psk = Data(base64Encoded: pskBase64), psk.count == BleLiteCrypto.keyByteLength else {
        reject("INVALID_KEY", "Pre-shared key must be valid Base64 decoding to exactly 32 bytes.")
        return
      }
      defer { psk.resetBytes(in: 0..<psk.count) }

      let timeout = Int64(reassemblyTimeoutMs)
      let window = Int(replayWindowSize)
      guard (1000...120_000).contains(timeout), (16...64).contains(window) else {
        reject("INVALID_OPTIONS", "Invalid reassemblyTimeoutMs or replayWindowSize.")
        return
      }

      do {
        self.stopBroadcastLocked(emitStopped: false)
        self.stopScanningLocked()
        try self.protocolEngine.configure(
          psk: psk,
          serviceUuidUpper: normalizedUuid,
          reassemblyTimeoutMs: timeout,
          replayWindowSize: window
        )
        resolve()
      } catch {
        reject("CRYPTO_ERROR", "Failed to derive channel keys.")
      }
    }
  }

  @objc public func rotateIdentity(
    resolve: @escaping (String) -> Void,
    reject: @escaping (String, String) -> Void
  ) {
    queue.async {
      guard self.protocolEngine.isConfigured else {
        reject("NOT_CONFIGURED", "Channel must be configured before rotating identity.")
        return
      }
      do {
        resolve(try self.protocolEngine.rotateIdentity())
      } catch {
        reject("CRYPTO_ERROR", "Failed to rotate local sender identity.")
      }
    }
  }

  @objc public func clearReplayCache(resolve: @escaping () -> Void) {
    queue.async {
      self.protocolEngine.clearReplayCache()
      resolve()
    }
  }

  @objc public func startBroadcast(
    payloadBase64: String,
    frameIntervalMs: Double,
    repeatCount: Double,
    ttlMs: Double,
    preferMultiFrame: Bool,
    resolve: @escaping (NSDictionary) -> Void,
    reject: @escaping (String, String) -> Void
  ) {
    queue.async { [weak self] in
      guard let self else { return }
      guard let serviceHex = self.protocolEngine.activeServiceUuidUpper else {
        reject("NOT_CONFIGURED", "Channel must be configured before broadcasting.")
        return
      }
      guard let payload = Data(base64Encoded: payloadBase64), payload.count <= BleLiteProtocol.maxMessageBytes else {
        reject("INVALID_PAYLOAD", "Payload must be valid Base64 within maximum size.")
        return
      }

      let peripheral = self.ensurePeripheralManager()
      self.whenPeripheralReady(peripheral) { [weak self] state in
        guard let self else { return }
        if let stateError = self.checkReadyState(state) {
          reject(stateError.0, stateError.1)
          return
        }
        guard let activeServiceHex = self.protocolEngine.activeServiceUuidUpper else {
          reject("NOT_CONFIGURED", "Channel must be configured before broadcasting.")
          return
        }

        let encoded: EncodedTransmission
        do {
          encoded = try self.protocolEngine.buildFrames(
            payload: payload,
            preferMultiFrame: preferMultiFrame
          )
        } catch {
          reject("CRYPTO_ERROR", "Failed to encrypt and frame payload.")
          return
        }

        self.stopBroadcastLocked(emitStopped: true)
        self.broadcastCounter += 1
        let broadcastId = "bc-\(self.broadcastCounter)"
        self.activeBroadcastId = broadcastId
        self.pendingStartBroadcastId = broadcastId
        self.protocolEngine.setLocalFrames(encoded.frames)

        let discoveryUuid = CBUUID(string: activeServiceHex)
        let intervalMs = max(50, Int(frameIntervalMs))
        let repeats = max(0, Int(repeatCount))
        let ttl = max(0, Int(ttlMs))

        if ttl > 0 {
          let timer = DispatchSource.makeTimerSource(queue: self.queue)
          timer.schedule(deadline: .now() + .milliseconds(ttl))
          timer.setEventHandler { [weak self] in
            guard let self, self.activeBroadcastId == broadcastId else { return }
            self.stopBroadcastLocked(emitStopped: false)
            self.emitBroadcastState(broadcastId: broadcastId, state: "completed", errorCode: nil, errorMessage: nil)
          }
          timer.resume()
          self.ttlTimer = timer
        }

        if encoded.frames.count == 1 {
          self.advertiseFrame(peripheral: peripheral, discoveryUuid: discoveryUuid, frame: encoded.frames[0])
          if repeats > 0 {
            let timer = DispatchSource.makeTimerSource(queue: self.queue)
            timer.schedule(deadline: .now() + .milliseconds(intervalMs * repeats))
            timer.setEventHandler { [weak self] in
              guard let self, self.activeBroadcastId == broadcastId else { return }
              self.stopBroadcastLocked(emitStopped: false)
              self.emitBroadcastState(broadcastId: broadcastId, state: "completed", errorCode: nil, errorMessage: nil)
            }
            timer.resume()
            self.carouselTimer = timer
          }
        } else {
          var tick = 0
          let totalTicks = repeats > 0 ? encoded.frames.count * repeats : Int.max
          let timer = DispatchSource.makeTimerSource(queue: self.queue)
          timer.schedule(deadline: .now(), repeating: .milliseconds(intervalMs))
          timer.setEventHandler { [weak self] in
            guard let self, self.activeBroadcastId == broadcastId else { return }
            if tick >= totalTicks {
              self.stopBroadcastLocked(emitStopped: false)
              self.emitBroadcastState(broadcastId: broadcastId, state: "completed", errorCode: nil, errorMessage: nil)
              return
            }
            let frame = encoded.frames[tick % encoded.frames.count]
            tick += 1
            self.advertiseFrame(peripheral: peripheral, discoveryUuid: discoveryUuid, frame: frame)
          }
          timer.resume()
          self.carouselTimer = timer
        }

        resolve([
          "broadcastId": broadcastId,
          "frameCount": encoded.frames.count,
          "mode": encoded.mode,
        ])
      }
      _ = serviceHex
    }
  }

  @objc public func stopBroadcast(resolve: @escaping () -> Void) {
    queue.async {
      self.stopBroadcastLocked(emitStopped: true)
      resolve()
    }
  }

  @objc public func startScanning(
    resolve: @escaping () -> Void,
    reject: @escaping (String, String) -> Void
  ) {
    queue.async { [weak self] in
      guard let self else { return }
      guard let serviceHex = self.protocolEngine.activeServiceUuidUpper else {
        reject("NOT_CONFIGURED", "Channel must be configured before scanning.")
        return
      }
      let central = self.ensureCentralManager()
      self.whenCentralReady(central) { [weak self] state in
        guard let self else { return }
        if let stateError = self.checkReadyState(state) {
          reject(stateError.0, stateError.1)
          return
        }
        guard let activeServiceHex = self.protocolEngine.activeServiceUuidUpper else {
          reject("NOT_CONFIGURED", "Channel must be configured before scanning.")
          return
        }

        self.stopScanningLocked()
        let discoveryUuid = CBUUID(string: activeServiceHex)
        self.activeDiscoveryUuid = discoveryUuid
        self.isScanningActive = true
        central.scanForPeripherals(
          withServices: [discoveryUuid],
          options: [CBCentralManagerScanOptionAllowDuplicatesKey: true]
        )
        resolve()
      }
      _ = serviceHex
    }
  }

  @objc public func stopScanning(resolve: @escaping () -> Void) {
    queue.async {
      self.stopScanningLocked()
      self.protocolEngine.clearPartialMessages()
      resolve()
    }
  }

  @objc public func destroy(resolve: @escaping () -> Void) {
    queue.async {
      self.stopBroadcastLocked(emitStopped: false)
      self.stopScanningLocked()
      self.protocolEngine.destroy()
      resolve()
    }
  }

  deinit {
    carouselTimer?.cancel()
    ttlTimer?.cancel()
    peripheralManager?.stopAdvertising()
    centralManager?.stopScan()
    protocolEngine.destroy()
  }

  // MARK: - CBCentralManagerDelegate

  public func centralManagerDidUpdateState(_ central: CBCentralManager) {
    let mapped = mapState(central.state)
    if central.state != .unknown {
      if !pendingStateResolvers.isEmpty {
        let resolvers = pendingStateResolvers
        pendingStateResolvers.removeAll()
        for resolver in resolvers {
          resolver(mapped)
        }
      }
      if !pendingCentralReady.isEmpty {
        let callbacks = pendingCentralReady
        pendingCentralReady.removeAll()
        for callback in callbacks {
          callback(central.state)
        }
      }
    }
    if central.state != .poweredOn && isScanningActive {
      stopScanningLocked()
    }
    emitBluetoothStateIfChanged(mapped)
  }

  public func centralManager(
    _ central: CBCentralManager,
    didDiscover peripheral: CBPeripheral,
    advertisementData: [String: Any],
    rssi RSSI: NSNumber
  ) {
    guard isScanningActive, let discoveryUuid = activeDiscoveryUuid else { return }
    guard let serviceUuids = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] else {
      return
    }
    let nowMs = Int64(Date().timeIntervalSince1970 * 1000.0)
    let rssiValue = RSSI.intValue
    for uuid in serviceUuids {
      if uuid == discoveryUuid || uuid.data.count != BleLiteCrypto.frameBytes {
        continue
      }
      if let decoded = protocolEngine.processIncomingFrame(uuid.data, rssi: rssiValue, nowMs: nowMs) {
        let payload: NSDictionary = [
          "payloadBase64": decoded.payload.base64EncodedString(),
          "senderId": decoded.senderId,
          "sequence": NSNumber(value: decoded.sequence),
          "rssi": NSNumber(value: decoded.rssi),
          "receivedAt": NSNumber(value: decoded.receivedAtMs),
          "mode": decoded.mode,
          "frameCount": NSNumber(value: decoded.frameCount),
        ]
        delegate?.bleLiteDidReceiveMessage(payload)
      }
    }
  }

  // MARK: - CBPeripheralManagerDelegate

  public func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
    if peripheral.state != .unknown && !pendingPeripheralReady.isEmpty {
      let callbacks = pendingPeripheralReady
      pendingPeripheralReady.removeAll()
      for callback in callbacks {
        callback(peripheral.state)
      }
    }
    if peripheral.state != .poweredOn, let activeId = activeBroadcastId {
      stopBroadcastLocked(emitStopped: false)
      emitBroadcastState(
        broadcastId: activeId,
        state: "error",
        errorCode: "BLUETOOTH_OFF",
        errorMessage: "Bluetooth peripheral manager is no longer powered on."
      )
    }
    emitBluetoothStateIfChanged(mapState(peripheral.state))
  }

  public func peripheralManagerDidStartAdvertising(_ peripheral: CBPeripheralManager, error: Error?) {
    guard let broadcastId = activeBroadcastId else { return }
    if let error {
      stopBroadcastLocked(emitStopped: false)
      emitBroadcastState(
        broadcastId: broadcastId,
        state: "error",
        errorCode: "ADVERTISE_FAILED",
        errorMessage: error.localizedDescription
      )
      delegate?.bleLiteDidEmitError("ADVERTISE_FAILED", message: error.localizedDescription)
      return
    }
    if pendingStartBroadcastId == broadcastId {
      pendingStartBroadcastId = nil
      emitBroadcastState(broadcastId: broadcastId, state: "started", errorCode: nil, errorMessage: nil)
    }
  }

  // MARK: - Private Helpers

  private func whenCentralReady(
    _ central: CBCentralManager,
    completion: @escaping (CBManagerState) -> Void
  ) {
    if central.state != .unknown {
      completion(central.state)
    } else {
      pendingCentralReady.append(completion)
    }
  }

  private func whenPeripheralReady(
    _ peripheral: CBPeripheralManager,
    completion: @escaping (CBManagerState) -> Void
  ) {
    if peripheral.state != .unknown {
      completion(peripheral.state)
    } else {
      pendingPeripheralReady.append(completion)
    }
  }

  private func ensureCentralManager() -> CBCentralManager {
    if let existing = centralManager {
      return existing
    }
    let manager = CBCentralManager(
      delegate: self,
      queue: queue,
      options: [CBCentralManagerOptionShowPowerAlertKey: false]
    )
    centralManager = manager
    return manager
  }

  private func ensurePeripheralManager() -> CBPeripheralManager {
    if let existing = peripheralManager {
      return existing
    }
    let manager = CBPeripheralManager(
      delegate: self,
      queue: queue,
      options: [CBPeripheralManagerOptionShowPowerAlertKey: false]
    )
    peripheralManager = manager
    return manager
  }

  private func advertiseFrame(
    peripheral: CBPeripheralManager,
    discoveryUuid: CBUUID,
    frame: Data
  ) {
    if peripheral.isAdvertising {
      peripheral.stopAdvertising()
    }
    let frameUuid = CBUUID(data: frame)
    peripheral.startAdvertising([
      CBAdvertisementDataServiceUUIDsKey: [discoveryUuid, frameUuid]
    ])
  }

  private func stopBroadcastLocked(emitStopped: Bool) {
    carouselTimer?.cancel()
    carouselTimer = nil
    ttlTimer?.cancel()
    ttlTimer = nil
    if peripheralManager?.isAdvertising == true {
      peripheralManager?.stopAdvertising()
    }
    protocolEngine.clearLocalFrames()
    pendingStartBroadcastId = nil
    let prevId = activeBroadcastId
    activeBroadcastId = nil
    if emitStopped, let prevId {
      emitBroadcastState(broadcastId: prevId, state: "stopped", errorCode: nil, errorMessage: nil)
    }
  }

  private func stopScanningLocked() {
    if isScanningActive {
      centralManager?.stopScan()
    }
    isScanningActive = false
    activeDiscoveryUuid = nil
  }

  private func checkReadyState(_ state: CBManagerState) -> (String, String)? {
    switch state {
    case .poweredOn:
      return nil
    case .poweredOff:
      return ("BLUETOOTH_OFF", "Bluetooth adapter is powered off.")
    case .unauthorized:
      return ("PERMISSION_DENIED", "Bluetooth permission is denied or restricted.")
    case .unsupported:
      return ("BLE_UNAVAILABLE", "Bluetooth Low Energy is unsupported on this device.")
    default:
      return ("BLUETOOTH_OFF", "Bluetooth adapter is not ready (state: \(mapState(state))).")
    }
  }

  private func mapState(_ state: CBManagerState) -> String {
    switch state {
    case .poweredOn: return "poweredOn"
    case .poweredOff: return "poweredOff"
    case .unauthorized: return "unauthorized"
    case .unsupported: return "unsupported"
    case .resetting: return "resetting"
    default: return "unknown"
    }
  }

  private func emitBluetoothStateIfChanged(_ state: String) {
    guard state != lastReportedState else { return }
    lastReportedState = state
    delegate?.bleLiteDidChangeBluetoothState(state)
  }

  private func emitBroadcastState(
    broadcastId: String,
    state: String,
    errorCode: String?,
    errorMessage: String?
  ) {
    let payload: NSDictionary = [
      "broadcastId": broadcastId,
      "state": state,
      "errorCode": errorCode ?? NSNull(),
      "errorMessage": errorMessage ?? NSNull(),
    ]
    delegate?.bleLiteDidChangeBroadcastState(payload)
  }
}
