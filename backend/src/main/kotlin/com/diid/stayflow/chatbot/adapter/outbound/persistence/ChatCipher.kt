package com.diid.stayflow.chatbot.adapter.outbound.persistence

import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** AAD binds ciphertext to its accommodation, owner and field; keys never live in the DB. */
class ChatCipher(
    encodedKey: String,
) {
    private val key =
        Base64
            .getDecoder()
            .decode(
                encodedKey,
            ).also { require(it.size == 32) { "CHATBOT_ENCRYPTION_KEY must encode 32 bytes" } }
    private val random = SecureRandom()

    fun seal(
        value: String,
        aad: String,
    ): ByteArray {
        val nonce = ByteArray(12).also(random::nextBytes)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
        cipher.updateAAD(aad.toByteArray())
        return byteArrayOf(1) + nonce + cipher.doFinal(value.toByteArray())
    }

    fun open(
        value: ByteArray,
        aad: String,
    ): String {
        require(value.size >= 29 && value[0] == 1.toByte())
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, value.copyOfRange(1, 13)))
        cipher.updateAAD(aad.toByteArray())
        return String(cipher.doFinal(value.copyOfRange(13, value.size)), Charsets.UTF_8)
    }

    fun hmac(value: String): ByteArray =
        Mac.getInstance("HmacSHA256").run {
            init(SecretKeySpec(key, "HmacSHA256"))
            doFinal(
                (
                    "chatbot-request-v1\u0000" +
                        value
                ).toByteArray(),
            )
        }
}
