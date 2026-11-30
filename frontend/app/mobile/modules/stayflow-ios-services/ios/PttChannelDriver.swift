import AVFAudio
import CryptoKit
import ExpoModulesCore
import Foundation
import PushToTalk
import UIKit
import WebRTC

// Only Apple/RTC lifetime lives here. TypeScript obtains scoped credentials and
// the backend rechecks staff availability before every push or media join.
@available(iOS 16.0, *)
final class PttChannelDriver: NSObject, PTChannelManagerDelegate, PTChannelRestorationDelegate {
  static let shared = PttChannelDriver()
  private var previousManualAudio: Bool?
  private var leaveWaiter: CheckedContinuation<Void, Never>?
  private var leaveTimeout: DispatchWorkItem?
  private var manager: PTChannelManager?
  private var initialization: Task<PTChannelManager, Error>?
  private var joinWaiter: CheckedContinuation<[String: String], Error>?
  private var transmitWaiter: CheckedContinuation<Void, Error>?
  private var joinTimeout: DispatchWorkItem?
  private var transmitTimeout: DispatchWorkItem?
  private var incomingTimeout: DispatchWorkItem?
  private var requested: UUID?
  private var token: String?
  private var channelName = "StayFlow"
  private var audioActive = false
  private var transmitting = false
  private var expiry: Date?
  private var pendingEvents: [[String: Any]] = []
  var onEvent: (([String: Any]) -> Void)?
  private let defaults = UserDefaults.standard
  private let metadataKey = "stayflow.ptt.channel.v1"

  func boot() {
    Task { @MainActor in _ = try? await ready() }
  }
  @MainActor private func ready() async throws -> PTChannelManager {
    if let manager { return manager }
    if let initialization { return try await initialization.value }
    let task = Task { @MainActor in
      try await withCheckedThrowingContinuation {
        (continuation: CheckedContinuation<PTChannelManager, Error>) in
        PTChannelManager.channelManager(delegate: self, restorationDelegate: self) {
          manager, error in
          if let error {
            continuation.resume(throwing: error)
          } else if let manager {
            self.manager = manager
            continuation.resume(returning: manager)
          } else {
            continuation.resume(throwing: self.failure("Push to Talk is unavailable"))
          }
        }
      }
    }
    initialization = task
    do { return try await task.value } catch {
      initialization = nil
      throw error
    }
  }
  private func failure(_ message: String) -> NSError {
    NSError(domain: "StayFlowPTT", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
  }
  private func emit(_ type: String, _ data: [String: Any] = [:]) {
    var event = data
    event["type"] = type
    if let id = manager?.activeChannelUUID ?? requested {
      event["channelUUID"] = id.uuidString.lowercased()
    }
    if let onEvent {
      onEvent(event)
    } else {
      pendingEvents.append(event)
      if pendingEvents.count > 16 { pendingEvents.removeFirst() }
    }
  }
  func setExpiry(_ raw: String) {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    expiry = formatter.date(from: raw)
    if expiry == nil {
      formatter.formatOptions = [.withInternetDateTime]
      expiry = formatter.date(from: raw)
    }
    defaults.set(expiry?.timeIntervalSince1970, forKey: "stayflow.ptt.expiry.v1")
  }
  func drain() -> [[String: Any]] {
    defer { pendingEvents.removeAll() }
    return pendingEvents
  }
  func uuid(scope: String, channel: String) -> UUID {
    var bytes = Array(Insecure.MD5.hash(data: Data((scope + "\u{0}" + channel).utf8)))
    bytes[6] = (bytes[6] & 0x0f) | 0x30
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    return UUID(
      uuid: (
        bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7], bytes[8],
        bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]
      ))
  }
  @MainActor func join(scope: String, channel: String, name: String, expiresAt: String) async throws
    -> [String:
    String]
  {
    let manager = try await ready()
    let id = uuid(scope: scope, channel: channel)
    if let current = manager.activeChannelUUID, current != id { await leaveAndWait() }
    setExpiry(expiresAt)
    if manager.activeChannelUUID == id, let token {
      return ["channelUUID": id.uuidString.lowercased(), "token": token]
    }
    guard manager.activeChannelUUID == nil, joinWaiter == nil else {
      throw failure("Leave the previous PTT channel before joining")
    }
    requested = id
    channelName = name
    token = nil
    defaults.set(["uuid": id.uuidString, "name": name], forKey: metadataKey)
    // PushToTalk owns AVAudioSession activation. WebRTC must not activate it itself.
    let rtc = RTCAudioSession.sharedInstance()
    previousManualAudio = rtc.useManualAudio
    rtc.useManualAudio = true
    rtc.isAudioEnabled = false
    try AVAudioSession.sharedInstance().setCategory(
      .playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetooth])
    return try await withCheckedThrowingContinuation { continuation in
      joinWaiter = continuation
      let timeout = DispatchWorkItem { [weak self] in
        guard let self else { return }
        self.failJoin(self.failure("PTT registration timed out"))
        self.leave()
      }
      joinTimeout = timeout
      DispatchQueue.main.asyncAfter(deadline: .now() + 8, execute: timeout)
      manager.requestJoinChannel(
        channelUUID: id, descriptor: PTChannelDescriptor(name: name, image: nil))
    }
  }
  private func completeJoin() {
    guard let manager, let id = requested, manager.activeChannelUUID == id, let token,
      let continuation = joinWaiter
    else { return }
    joinTimeout?.cancel()
    joinTimeout = nil
    joinWaiter = nil
    continuation.resume(returning: ["channelUUID": id.uuidString.lowercased(), "token": token])
  }
  private func failJoin(_ error: Error) {
    joinTimeout?.cancel()
    joinTimeout = nil
    let continuation = joinWaiter
    joinWaiter = nil
    continuation?.resume(throwing: error)
  }
  @MainActor func leaveAndWait() async {
    guard manager?.activeChannelUUID != nil else {
      leave()
      return
    }
    await withCheckedContinuation { continuation in
      leaveWaiter?.resume()
      leaveWaiter = continuation
      let timeout = DispatchWorkItem { [weak self] in
        guard let self else { return }
        let pending = self.leaveWaiter
        self.leaveWaiter = nil
        pending?.resume()
      }
      leaveTimeout?.cancel()
      leaveTimeout = timeout
      DispatchQueue.main.asyncAfter(deadline: .now() + 2, execute: timeout)
      leave()
    }
  }
  func leave() {
    failJoin(failure("PTT channel was closed"))
    let continuation = transmitWaiter
    transmitWaiter = nil
    continuation?.resume(throwing: failure("PTT channel was closed"))
    transmitTimeout?.cancel()
    incomingTimeout?.cancel()
    token = nil
    defaults.removeObject(forKey: metadataKey)
    defaults.removeObject(forKey: "stayflow.ptt.expiry.v1")
    expiry = nil
    if let manager, let id = manager.activeChannelUUID { manager.leaveChannel(channelUUID: id) }
    requested = nil
  }
  @MainActor func begin() async throws {
    guard let expiry, expiry > Date(), UIApplication.shared.applicationState == .active,
      let manager,
      let id = manager.activeChannelUUID
    else {
      throw failure("Open the app and join a PTT channel to transmit")
    }
    guard transmitWaiter == nil else { throw failure("PTT transmission is already starting") }
    try await withCheckedThrowingContinuation { continuation in
      transmitWaiter = continuation
      let timeout = DispatchWorkItem { [weak self] in
        guard let self else { return }
        let continuation = self.transmitWaiter
        self.transmitWaiter = nil
        self.end()
        continuation?.resume(throwing: self.failure("PTT audio activation timed out"))
      }
      transmitTimeout = timeout
      DispatchQueue.main.asyncAfter(deadline: .now() + 3, execute: timeout)
      manager.requestBeginTransmitting(channelUUID: id)
    }
  }
  private func completeTransmission() {
    guard audioActive, transmitting else { return }
    transmitTimeout?.cancel()
    transmitTimeout = nil
    let continuation = transmitWaiter
    transmitWaiter = nil
    continuation?.resume()
  }
  func end() {
    if let manager, let id = manager.activeChannelUUID { manager.stopTransmitting(channelUUID: id) }
  }
  func endReceiving() {
    incomingTimeout?.cancel()
    incomingTimeout = nil
    if let manager, let id = manager.activeChannelUUID {
      manager.setActiveRemoteParticipant(nil, channelUUID: id, completionHandler: nil)
    }
  }
  func background(_ background: Bool) {
    if background { end() }
    if let manager, let id = manager.activeChannelUUID {
      manager.setTransmissionMode(
        background ? .listenOnly : .fullDuplex, channelUUID: id, completionHandler: nil)
    }
  }
  func connected() {
    incomingTimeout?.cancel()
    incomingTimeout = nil
  }
  func channelDescriptor(restoredChannelUUID channelUUID: UUID) -> PTChannelDescriptor {
    let saved = defaults.dictionary(forKey: metadataKey)
    let storedExpiry = defaults.double(forKey: "stayflow.ptt.expiry.v1")
    expiry = storedExpiry > 0 ? Date(timeIntervalSince1970: storedExpiry) : nil
    requested = channelUUID
    channelName = saved?["name"] as? String ?? "StayFlow"
    return PTChannelDescriptor(name: channelName, image: nil)
  }
  func channelManager(
    _ channelManager: PTChannelManager, didJoinChannel channelUUID: UUID,
    reason: PTChannelJoinReason
  ) {
    channelManager.setTransmissionMode(
      UIApplication.shared.applicationState == .active ? .fullDuplex : .listenOnly,
      channelUUID: channelUUID, completionHandler: nil)
    completeJoin()
    emit("joined")
  }
  func channelManager(
    _ channelManager: PTChannelManager, didLeaveChannel channelUUID: UUID,
    reason: PTChannelLeaveReason
  ) {
    token = nil
    requested = nil
    audioActive = false
    transmitting = false
    let rtc = RTCAudioSession.sharedInstance()
    if let previousManualAudio {
      rtc.useManualAudio = previousManualAudio
      self.previousManualAudio = nil
    }
    leaveTimeout?.cancel()
    leaveTimeout = nil
    let pending = leaveWaiter
    leaveWaiter = nil
    pending?.resume()
    defaults.removeObject(forKey: metadataKey)
    emit("left", ["channelUUID": channelUUID.uuidString.lowercased()])
    failJoin(failure("PTT channel was closed"))
  }
  func channelManager(
    _ channelManager: PTChannelManager, receivedEphemeralPushToken pushToken: Data
  ) {
    token = pushToken.map { String(format: "%02x", $0) }.joined()
    completeJoin()
    if let token { emit("token", ["token": token]) }
  }
  func channelManager(
    _ channelManager: PTChannelManager, channelUUID: UUID,
    didBeginTransmittingFrom source: PTChannelTransmitRequestSource
  ) {
    if UIApplication.shared.applicationState != .active {
      end()
      return
    }
    transmitting = true
    completeTransmission()
    emit("transmit-start")
  }
  func channelManager(
    _ channelManager: PTChannelManager, channelUUID: UUID,
    didEndTransmittingFrom source: PTChannelTransmitRequestSource
  ) {
    transmitting = false
    emit("transmit-end")
  }
  func incomingPushResult(
    channelManager: PTChannelManager, channelUUID: UUID, pushPayload: [String: Any]
  ) -> PTPushResult {
    guard let expiry, expiry > Date(), let saved = defaults.dictionary(forKey: metadataKey),
      saved["uuid"] as? String == channelUUID.uuidString,
      pushPayload["channelUUID"] as? String == channelUUID.uuidString.lowercased()
    else { return .leaveChannel }
    emit(
      "incoming",
      [
        "speaker": pushPayload["speaker"] as? String ?? "StayFlow",
        "participantIdentity": pushPayload["participantIdentity"] as? String ?? "",
        "wakeId": pushPayload["wakeId"] as? String ?? "",
      ])
    let timeout = DispatchWorkItem { [weak self] in self?.endReceiving() }
    incomingTimeout?.cancel()
    incomingTimeout = timeout
    DispatchQueue.main.asyncAfter(deadline: .now() + 15, execute: timeout)
    return .activeRemoteParticipant(
      PTParticipant(name: pushPayload["speaker"] as? String ?? "StayFlow", image: nil))
  }
  func channelManager(_ channelManager: PTChannelManager, didActivate audioSession: AVAudioSession)
  {
    audioActive = true
    let rtc = RTCAudioSession.sharedInstance()
    rtc.audioSessionDidActivate(audioSession)
    rtc.isAudioEnabled = true
    completeTransmission()
    emit("audio-active")
  }
  func channelManager(
    _ channelManager: PTChannelManager, didDeactivate audioSession: AVAudioSession
  ) {
    audioActive = false
    let rtc = RTCAudioSession.sharedInstance()
    rtc.isAudioEnabled = false
    rtc.audioSessionDidDeactivate(audioSession)
    emit("audio-inactive")
  }
  func channelManager(
    _ channelManager: PTChannelManager, failedToJoinChannel channelUUID: UUID, error: Error
  ) { failJoin(error) }
  func channelManager(
    _ channelManager: PTChannelManager, failedToBeginTransmittingInChannel channelUUID: UUID,
    error: Error
  ) {
    let continuation = transmitWaiter
    transmitWaiter = nil
    transmitTimeout?.cancel()
    continuation?.resume(throwing: error)
  }
}

public final class StayFlowAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    if #available(iOS 16.0, *) { PttChannelDriver.shared.boot() }
    return true
  }
}
