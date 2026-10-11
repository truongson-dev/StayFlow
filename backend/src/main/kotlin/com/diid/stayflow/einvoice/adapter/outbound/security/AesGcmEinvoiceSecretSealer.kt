package com.diid.stayflow.einvoice.adapter.outbound.security

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceSecretSealer
import com.diid.stayflow.einvoice.domain.exception.unavailable
import com.diid.stayflow.einvoice.domain.model.ProviderSecret
import com.fasterxml.jackson.databind.ObjectMapper
import java.security.GeneralSecurityException
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * `secret_ref = v1:<keyId>:<nonce>:<ciphertext>`: AES-256-GCM over `{clientId, clientSecret, password}` with a random
 * 96-bit nonce and AAD `accommodationId|MISA`, so a sealed secret cannot be moved to another accommodation. Missing
 * or unknown keys fail closed as EINVOICE_UNAVAILABLE; plaintext and key material never reach messages or logs.
 */
class AesGcmEinvoiceSecretSealer(
    private val keys: EinvoiceSecretKeys,
) : EinvoiceSecretSealer {
    private val random = SecureRandom()
    private val json = ObjectMapper()

    override fun seal(
        accommodationId: String,
        secret: ProviderSecret,
    ): String {
        val (keyId, key) = keys.active ?: unavailable(NOT_CONFIGURED)
        val nonce = ByteArray(NONCE_BYTES).also(random::nextBytes)
        val payload =
            json.writeValueAsBytes(
                mapOf("clientId" to secret.clientId, "clientSecret" to secret.clientSecret, "password" to secret.password),
            )
        val sealed = cipher(Cipher.ENCRYPT_MODE, key, nonce, accommodationId).doFinal(payload)
        return listOf(VERSION, keyId, ENCODER.encodeToString(nonce), ENCODER.encodeToString(sealed)).joinToString(":")
    }

    override fun open(
        accommodationId: String,
        secretRef: String,
    ): ProviderSecret {
        val parts = secretRef.split(':')
        if (parts.size != 4 || parts[0] != VERSION) unavailable(UNREADABLE)
        val key = keys.decryption[parts[1]] ?: unavailable(NOT_CONFIGURED)
        val plain =
            try {
                cipher(Cipher.DECRYPT_MODE, key, DECODER.decode(parts[2]), accommodationId).doFinal(DECODER.decode(parts[3]))
            } catch (_: GeneralSecurityException) {
                unavailable(UNREADABLE)
            } catch (_: IllegalArgumentException) {
                unavailable(UNREADABLE)
            }
        val node = json.readTree(plain)
        return ProviderSecret(
            node.path("clientId").asText(""),
            node.path("clientSecret").asText(""),
            node.path("password").asText(""),
        )
    }

    private fun cipher(
        mode: Int,
        key: ByteArray,
        nonce: ByteArray,
        accommodationId: String,
    ): Cipher =
        Cipher.getInstance(TRANSFORMATION).apply {
            init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, nonce))
            updateAAD("$accommodationId|MISA".toByteArray(Charsets.UTF_8))
        }

    private companion object {
        const val VERSION = "v1"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val NONCE_BYTES = 12
        const val TAG_BITS = 128
        const val NOT_CONFIGURED = "E-invoice secret keys are not configured"
        const val UNREADABLE = "The stored MISA credentials cannot be opened"
        val ENCODER: Base64.Encoder = Base64.getEncoder()
        val DECODER: Base64.Decoder = Base64.getDecoder()
    }
}
