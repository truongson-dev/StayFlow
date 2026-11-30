import ExpoModulesCore
import FirebaseCore
import FirebaseMessaging

private func onMain<T>(_ action: () -> T) -> T {
  if Thread.isMainThread { return action() }
  return DispatchQueue.main.sync(execute: action)
}

// Firebase's delegate owns token rotation. Expo Notifications retains the APNs /
// UNUserNotificationCenter delegates and presentation; no second notification UI.
private final class FirebaseTokenProvider: NSObject, MessagingDelegate {
  static let shared = FirebaseTokenProvider()
  var onToken: ((String) -> Void)?

  @MainActor func configure() throws {
    guard Bundle.main.url(forResource: "GoogleService-Info", withExtension: "plist") != nil else {
      throw NSError(
        domain: "StayFlowPush", code: 1,
        userInfo: [NSLocalizedDescriptionKey: "Firebase iOS configuration is missing"])
    }
    if FirebaseApp.app() == nil { FirebaseApp.configure() }
    Messaging.messaging().delegate = self
  }

  func messaging(_ messaging: Messaging, didReceiveRegistrationToken token: String?) {
    guard let token, !token.isEmpty else { return }
    onToken?(token)
  }

  @MainActor func token(apns: String) async throws -> String {
    let characters = Array(apns)
    guard !characters.isEmpty, characters.count % 2 == 0 else {
      throw NSError(
        domain: "StayFlowPush", code: 2,
        userInfo: [NSLocalizedDescriptionKey: "Invalid APNs device token"])
    }
    var bytes = Data()
    for index in stride(from: 0, to: characters.count, by: 2) {
      guard let byte = UInt8(String(characters[index...index + 1]), radix: 16) else {
        throw NSError(
          domain: "StayFlowPush", code: 2,
          userInfo: [NSLocalizedDescriptionKey: "Invalid APNs device token"])
      }
      bytes.append(byte)
    }
    try configure()
    // Explicit mapping works with Expo's APNs delegate; do not send an APNs token
    // to the backend's FCM registration API.
    Messaging.messaging().setAPNSToken(bytes, type: .unknown)
    return try await withCheckedThrowingContinuation { continuation in
      Messaging.messaging().token { token, error in
        if let error {
          continuation.resume(throwing: error)
        } else if let token, !token.isEmpty {
          continuation.resume(returning: token)
        } else {
          continuation.resume(
            throwing: NSError(
              domain: "StayFlowPush", code: 3,
              userInfo: [NSLocalizedDescriptionKey: "Firebase did not return a registration token"])
          )
        }
      }
    }
  }
}

public final class StayFlowIOSServicesModule: Module {
  public func definition() -> ModuleDefinition {
    Name("StayFlowIOSServices")
    Events("onFcmToken", "onPttEvent")
    // CFBundleVersion of the running app; the update notice compares it with the backend's published build.
    Function("installedBuild") { () -> String? in
      Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String
    }
    Function("isPttSupported") {
      if #available(iOS 16.0, *) { return true }
      return false
    }
    AsyncFunction("preparePtt") {
      (scope: String, channel: String, name: String, expiry: String) async throws -> [String:
        String] in
      guard #available(iOS 16.0, *) else {
        throw NSError(
          domain: "StayFlowPTT", code: 16,
          userInfo: [NSLocalizedDescriptionKey: "iOS 16 or newer is required for background voice"])
      }
      var registration = try await PttChannelDriver.shared.join(
        scope: scope, channel: channel, name: name, expiresAt: expiry)
      let key = "stayflow.ptt.installation.v1"
      let id = UserDefaults.standard.string(forKey: key) ?? UUID().uuidString.lowercased()
      UserDefaults.standard.set(id, forKey: key)
      registration["deviceId"] = "ios-ptt-" + id
      return registration
    }
    AsyncFunction("leavePtt") {
      if #available(iOS 16.0, *) { await PttChannelDriver.shared.leaveAndWait() }
    }
    AsyncFunction("beginPtt") {
      if #available(iOS 16.0, *) { try await PttChannelDriver.shared.begin() }
    }
    AsyncFunction("endPtt") {
      await MainActor.run { if #available(iOS 16.0, *) { PttChannelDriver.shared.end() } }
    }
    AsyncFunction("endReceivingPtt") {
      await MainActor.run { if #available(iOS 16.0, *) { PttChannelDriver.shared.endReceiving() } }
    }
    AsyncFunction("pttConnected") {
      await MainActor.run { if #available(iOS 16.0, *) { PttChannelDriver.shared.connected() } }
    }
    AsyncFunction("pttBackground") { (background: Bool) async in
      await MainActor.run {
        if #available(iOS 16.0, *) { PttChannelDriver.shared.background(background) }
      }
    }
    AsyncFunction("pttExpiry") { (expiry: String) async in
      await MainActor.run {
        if #available(iOS 16.0, *) { PttChannelDriver.shared.setExpiry(expiry) }
      }
    }
    Function("startPttObserving") {
      onMain {
        if #available(iOS 16.0, *) {
          PttChannelDriver.shared.onEvent = { [weak self] event in
            self?.sendEvent("onPttEvent", event)
          }
        }
      }
    }
    Function("drainPttEvents") { () -> [[String: Any]] in
      onMain {
        if #available(iOS 16.0, *) { return PttChannelDriver.shared.drain() }
        return []
      }
    }
    AsyncFunction("getFcmToken") { (apns: String) async throws -> String in
      try await FirebaseTokenProvider.shared.token(apns: apns)
    }
    OnStartObserving {
      FirebaseTokenProvider.shared.onToken = { [weak self] token in
        self?.sendEvent("onFcmToken", ["token": token])
      }
    }
    OnStopObserving {
      FirebaseTokenProvider.shared.onToken = nil
      onMain { if #available(iOS 16.0, *) { PttChannelDriver.shared.onEvent = nil } }
    }
    OnDestroy {
      FirebaseTokenProvider.shared.onToken = nil
      onMain {
        if #available(iOS 16.0, *) {
          PttChannelDriver.shared.onEvent = nil
          PttChannelDriver.shared.leave()
        }
      }
    }
  }
}
