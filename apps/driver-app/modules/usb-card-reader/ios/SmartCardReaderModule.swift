import CryptoTokenKit
import ExpoModulesCore

/**
 * The iPhone side of the card reader. iOS drives a standard USB card reader itself (CryptoTokenKit), so this only passes whole card
 * commands and answers through: no USB, no reader protocol and no card knowledge. That all lives in TypeScript
 * (`lib/tachograph-card`). Bytes cross to JavaScript as base64. It needs the `com.apple.security.smartcard` entitlement
 * (app.config.ts): without it iOS may give the app no slot manager at all, which `readers` reports rather than hides.
 */
public class SmartCardReaderModule: Module {
  private var card: TKSmartCard?

  public func definition() -> ModuleDefinition {
    Name("SmartCardReader")

    // What iOS shows the app: whether there is a slot manager at all, and the names of the reader slots.
    AsyncFunction("readers") { () -> [String: Any] in
      guard let manager = TKSmartCardSlotManager.default else {
        return ["available": false, "slots": [String]()]
      }
      return ["available": true, "slots": manager.slotNames]
    }

    // Whether there is a card in that slot.
    AsyncFunction("cardState") { (name: String, promise: Promise) in
      self.withSlot(name, promise) { slot in
        let state: String
        switch slot.state {
        case .missing: state = "missing"
        case .empty: state = "empty"
        case .probing: state = "probing"
        case .muteCard: state = "mute"
        case .validCard: state = "valid"
        @unknown default: state = "unknown"
        }
        promise.resolve(state)
      }
    }

    // Takes the card for this app and gives its answer-to-reset.
    AsyncFunction("connect") { (name: String, promise: Promise) in
      self.withSlot(name, promise) { slot in
        guard let card = slot.makeSmartCard() else {
          promise.reject("ERR_NO_CARD", "no card in the slot")
          return
        }
        card.beginSession { granted, error in
          guard granted else {
            promise.reject("ERR_SESSION", "no session with the card: \(Self.describe(error))")
            return
          }
          self.card = card
          promise.resolve(slot.atr?.bytes.base64EncodedString() ?? "")
        }
      }
    }

    // One command to the card; its answer, status bytes included.
    AsyncFunction("transmit") { (commandBase64: String, promise: Promise) in
      guard let card = self.card else {
        promise.reject("ERR_NOT_OPEN", "no card is connected")
        return
      }
      guard let command = Data(base64Encoded: commandBase64) else {
        promise.reject("ERR_TRANSMIT", "the command was not base64")
        return
      }
      card.transmit(command) { response, error in
        if let response = response {
          promise.resolve(response.base64EncodedString())
          return
        }
        let code = card.isValid ? "ERR_TRANSMIT" : "ERR_CARD_REMOVED"
        promise.reject(code, "the command did not go through: \(Self.describe(error))")
      }
    }

    Function("disconnect") {
      self.card?.endSession()
      self.card = nil
    }

    OnDestroy {
      self.card?.endSession()
      self.card = nil
    }
  }

  private func withSlot(_ name: String, _ promise: Promise, _ use: @escaping (TKSmartCardSlot) -> Void) {
    guard let manager = TKSmartCardSlotManager.default else {
      promise.reject("ERR_NO_READER", "iOS gave the app no smart-card slot manager")
      return
    }
    manager.getSlot(withName: name) { slot in
      guard let slot = slot else {
        promise.reject("ERR_NO_READER", "the reader slot has gone")
        return
      }
      use(slot)
    }
  }

  /** The error's domain and number, which is what there is to look up. */
  private static func describe(_ error: Error?) -> String {
    guard let error = error as NSError? else { return "no reason given" }
    return "\(error.domain) \(error.code)"
  }
}
