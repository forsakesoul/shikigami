package dev.mygo

import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import android.util.Base64
import org.json.JSONObject
import java.security.InvalidAlgorithmParameterException
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec

/**
 * A key in the phone's secure hardware that signs only after a fingerprint or a
 * face, with those that were known when it was made.
 */
class SealPlugin : MyGoPlugin {
    // busy is set while a prompt shows; main thread only.
    private var busy = false

    override fun call(method: String, args: JSONObject, reply: PluginReply) {
        if (Build.VERSION.SDK_INT < 28) {
            reply.failure(PluginFailure("Unavailable", "needs Android 9"))
            return
        }
        when (method) {
            "key" -> try {
                val raw = known() ?: if (args.optBoolean("make")) create() else ByteArray(0)
                reply.success(JSONObject().put("key", Base64.encodeToString(raw, Base64.NO_WRAP)))
            } catch (e: PluginFailure) {
                reply.failure(e)
            } catch (e: InvalidAlgorithmParameterException) { // there is no face or finger to ask for
                reply.failure(PluginFailure("NotEnrolled", e.toString()))
            } catch (e: Exception) {
                reply.failure(PluginFailure("Failed", e.toString()))
            }
            "sign" -> PluginHost.context.mainExecutor.execute { sign(args, reply) }
            else -> reply.failure(PluginFailure("NoMethod", method))
        }
    }

    private fun store() = KeyStore.getInstance(STORE).apply { load(null) }

    /** The point is the end of the usual form of a key of this kind. */
    private fun known(): ByteArray? =
        store().getCertificate(NAME)?.publicKey?.encoded?.let { it.copyOfRange(it.size - POINT, it.size) }

    @androidx.annotation.RequiresApi(28)
    private fun create(): ByteArray {
        try {
            make(true)
        } catch (e: StrongBoxUnavailableException) {
            make(false)
        }
        val key = store().getKey(NAME, null) as PrivateKey
        val info = KeyFactory.getInstance(key.algorithm, STORE).getKeySpec(key, KeyInfo::class.java)
        @Suppress("DEPRECATION")
        val safe = if (Build.VERSION.SDK_INT >= 31) {
            info.securityLevel == KeyProperties.SECURITY_LEVEL_STRONGBOX || info.securityLevel == KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT
        } else {
            info.isInsideSecureHardware
        }
        if (!safe) {
            store().deleteEntry(NAME)
            throw PluginFailure("Unavailable", "no secure hardware")
        }
        return known() ?: throw PluginFailure("Failed", "no public key")
    }

    @androidx.annotation.RequiresApi(28)
    private fun make(box: Boolean) {
        val spec = KeyGenParameterSpec.Builder(NAME, KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true)
            .setIsStrongBoxBacked(box)
        if (Build.VERSION.SDK_INT >= 30) {
            spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG) // each time anew
        }
        KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, STORE).apply { initialize(spec.build()) }.generateKeyPair()
    }

    @androidx.annotation.RequiresApi(28)
    private fun sign(args: JSONObject, reply: PluginReply) {
        val ctx = PluginHost.context
        val activity = PluginHost.activity
        when {
            busy -> { reply.failure(PluginFailure("Busy")); return }
            activity == null || activity.isFinishing || activity.isDestroyed || !activity.hasWindowFocus() -> { reply.failure(PluginFailure("Inactive")); return }
        }
        val pen: Signature
        val text: ByteArray
        try {
            text = Base64.decode(args.getString("text"), Base64.DEFAULT)
            val key = store().getKey(NAME, null) as? PrivateKey ?: throw PluginFailure("Gone")
            pen = Signature.getInstance("SHA256withECDSA").apply { initSign(key) }
        } catch (e: KeyPermanentlyInvalidatedException) { // the faces or fingers changed since
            store().deleteEntry(NAME)
            reply.failure(PluginFailure("Gone", e.toString()))
            return
        } catch (e: PluginFailure) {
            reply.failure(e)
            return
        } catch (e: Exception) {
            reply.failure(PluginFailure("Failed", e.toString()))
            return
        }
        busy = true
        var finished = false
        val done = { sig: ByteArray?, f: PluginFailure? ->
            if (!finished) {
                finished = true
                busy = false
                if (sig != null) {
                    reply.success(JSONObject().put("sig", Base64.encodeToString(sig, Base64.NO_WRAP)))
                } else {
                    reply.failure(f ?: PluginFailure("Failed"))
                }
            }
        }
        try {
            val prompt = BiometricPrompt.Builder(activity)
                .setTitle(args.optString("reason").ifEmpty { " " })
                .setNegativeButton(ctx.getString(android.R.string.cancel), ctx.mainExecutor) { _, _ -> done(null, PluginFailure("Canceled")) }
            if (Build.VERSION.SDK_INT >= 30) {
                prompt.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
            }
            prompt.build().authenticate(BiometricPrompt.CryptoObject(pen), CancellationSignal(), ctx.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(r: BiometricPrompt.AuthenticationResult) {
                    try {
                        val with = r.cryptoObject?.signature ?: throw IllegalStateException("no signature")
                        with.update(text)
                        done(with.sign(), null)
                    } catch (e: Exception) {
                        done(null, PluginFailure("Failed", e.toString()))
                    }
                }

                override fun onAuthenticationError(code: Int, msg: CharSequence) = done(null, failure(code, msg.toString()))
            })
        } catch (e: Exception) {
            done(null, PluginFailure("Failed", e.toString()))
        }
    }

    private fun failure(code: Int, msg: String) = when (code) {
        BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED, BiometricPrompt.BIOMETRIC_ERROR_CANCELED -> PluginFailure("Canceled")
        BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT, BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT_PERMANENT -> PluginFailure("NotRecognized", msg)
        BiometricPrompt.BIOMETRIC_ERROR_NO_BIOMETRICS -> PluginFailure("NotEnrolled", msg)
        BiometricPrompt.BIOMETRIC_ERROR_HW_UNAVAILABLE, BiometricPrompt.BIOMETRIC_ERROR_HW_NOT_PRESENT -> PluginFailure("Unavailable", msg)
        else -> PluginFailure("Failed", msg)
    }

    private companion object {
        const val STORE = "AndroidKeyStore"
        const val NAME = "shikigami-seal"
        const val POINT = 65
    }
}
