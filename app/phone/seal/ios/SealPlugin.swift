import LocalAuthentication
import Security
import UIKit

/// A key in the Secure Enclave that signs only after Face ID or Touch ID, with
/// the faces and fingers that were known when it was made.
final class SealPlugin: MyGoPlugin {
    private static let tag = Data("com.leeguooooo.shikigami.seal".utf8)
    // busy is set while a prompt shows; main thread only.
    private var busy = false

    func call(_ method: String, _ args: [String: Any], _ reply: @escaping PluginReply) {
        switch method {
        case "key":
            do {
                reply(.success(try known(make: args["make"] as? Bool ?? false)))
            } catch {
                reply(.failure(error))
            }
        case "sign":
            sign(args, reply)
        default:
            reply(.failure(PluginFailure("NoMethod", method)))
        }
    }

    private static func query(_ more: [CFString: Any]) -> CFDictionary {
        let own: [CFString: Any] = [
            kSecClass: kSecClassKey,
            kSecAttrApplicationTag: tag,
            kSecAttrKeyType: kSecAttrKeyTypeECSECPrimeRandom,
        ]
        return own.merging(more) { $1 } as CFDictionary
    }

    private func find(_ context: LAContext? = nil) -> SecKey? {
        var more: [CFString: Any] = [kSecReturnRef: true]
        if let context { more[kSecUseAuthenticationContext] = context }
        var found: CFTypeRef?
        guard SecItemCopyMatching(Self.query(more), &found) == errSecSuccess, let found else { return nil }
        return (found as! SecKey)
    }

    private func known(make: Bool) throws(PluginFailure) -> Any? {
        var key = find()
        if key == nil && make { key = try create() }
        guard let key else { return ["key": ""] }
        guard let open = SecKeyCopyPublicKey(key), let raw = SecKeyCopyExternalRepresentation(open, nil) as Data? else {
            throw PluginFailure("Failed", "no public key")
        }
        return ["key": raw.base64EncodedString()]
    }

    private func create() throws(PluginFailure) -> SecKey {
        var why: NSError?
        guard LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &why) else {
            throw PluginFailure("NotEnrolled", why?.localizedDescription ?? "")
        }
        var error: Unmanaged<CFError>?
        guard let rule = SecAccessControlCreateWithFlags(
            nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, [.privateKeyUsage, .biometryCurrentSet], &error)
        else {
            throw Self.failure(error)
        }
        let made = SecKeyCreateRandomKey([
            kSecAttrKeyType: kSecAttrKeyTypeECSECPrimeRandom,
            kSecAttrKeySizeInBits: 256,
            kSecAttrTokenID: kSecAttrTokenIDSecureEnclave,
            kSecPrivateKeyAttrs: [
                kSecAttrIsPermanent: true,
                kSecAttrApplicationTag: Self.tag,
                kSecAttrAccessControl: rule,
            ] as [CFString: Any],
        ] as [CFString: Any] as CFDictionary, &error)
        guard let made else { throw Self.failure(error) }
        return made
    }

    private func sign(_ args: [String: Any], _ reply: @escaping PluginReply) {
        guard let text = Data(base64Encoded: args["text"] as? String ?? ""), !text.isEmpty else {
            reply(.failure(PluginFailure("Failed", "nothing to sign")))
            return
        }
        if busy {
            reply(.failure(PluginFailure("Busy")))
            return
        }
        if UIApplication.shared.applicationState != .active {
            reply(.failure(PluginFailure("Inactive")))
            return
        }
        let context = LAContext()
        let reason = args["reason"] as? String ?? ""
        context.localizedReason = reason.isEmpty ? " " : reason
        guard let key = find(context) else {
            reply(.failure(PluginFailure("Gone")))
            return
        }
        busy = true
        // It waits for the face, so not on the main thread.
        DispatchQueue.global(qos: .userInitiated).async {
            var error: Unmanaged<CFError>?
            let sig = SecKeyCreateSignature(key, .ecdsaSignatureMessageX962SHA256, text as CFData, &error) as Data?
            DispatchQueue.main.async {
                self.busy = false
                if let sig {
                    reply(.success(["sig": sig.base64EncodedString()]))
                    return
                }
                let why = Self.failure(error)
                if why.code == "Gone" { SecItemDelete(Self.query([:])) }
                reply(.failure(why))
            }
        }
    }

    private static func failure(_ error: Unmanaged<CFError>?) -> PluginFailure {
        guard let e = error?.takeRetainedValue() as Error? else { return PluginFailure("Failed") }
        let ns = e as NSError
        if ns.domain == LAError.errorDomain {
            switch LAError.Code(rawValue: ns.code) {
            case .userCancel, .appCancel, .systemCancel, .userFallback: return PluginFailure("Canceled")
            case .authenticationFailed, .biometryLockout: return PluginFailure("NotRecognized", ns.localizedDescription)
            case .biometryNotAvailable, .biometryNotEnrolled, .passcodeNotSet: return PluginFailure("NotEnrolled", ns.localizedDescription)
            default: break
            }
        }
        // The faces or fingers changed since it was made.
        if ns.code == Int(errSecItemNotFound) || ns.code == Int(errSecAuthFailed) || ns.code == Int(errSecInvalidKeyRef) {
            return PluginFailure("Gone", ns.localizedDescription)
        }
        return PluginFailure("Failed", ns.localizedDescription)
    }
}
