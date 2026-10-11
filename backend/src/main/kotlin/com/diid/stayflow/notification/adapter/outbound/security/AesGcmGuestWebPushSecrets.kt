package com.diid.stayflow.notification.adapter.outbound.security

import com.diid.stayflow.notification.adapter.outbound.webpush.GuestWebPushValidator
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushBinding
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSecretsPort
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSubscription
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class AesGcmGuestWebPushSecrets(
    key: ByteArray,
    private val validator: GuestWebPushValidator,
) : GuestWebPushSecretsPort {
    private val secret = SecretKeySpec(key.copyOf().also { require(it.size == 32) { "Push encryption key must be 32 bytes" } }, "AES")
    private val random = SecureRandom()

    override fun fingerprint(subscription: GuestWebPushSubscription): String =
        MessageDigest
            .getInstance("SHA-256")
            .digest(subscription.endpoint.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }

    override fun validate(subscription: GuestWebPushSubscription) {
        try {
            validator.validate(subscription)
        } catch (_: Exception) {
            throw NotificationFailure("NOTIFICATION_INVALID_INPUT", NotificationFailureKind.INVALID_INPUT, "Invalid push subscription")
        }
    }

    override fun encrypt(
        subscription: GuestWebPushSubscription,
        binding: GuestWebPushBinding,
    ): String {
        validate(subscription)
        val nonce = ByteArray(12).also(random::nextBytes)
        val plaintext =
            ByteArrayOutputStream()
                .apply {
                    DataOutputStream(this).use {
                        it.writeUTF(subscription.endpoint)
                        it.writeUTF(subscription.p256dh)
                        it.writeUTF(subscription.auth)
                    }
                }.toByteArray()
        return try {
            "v1." +
                Base64.getUrlEncoder().withoutPadding().encodeToString(
                    nonce + cipher(Cipher.ENCRYPT_MODE, nonce, binding).doFinal(plaintext),
                )
        } finally {
            plaintext.fill(0)
        }
    }

    override fun decrypt(
        encrypted: String,
        binding: GuestWebPushBinding,
    ): GuestWebPushSubscription {
        require(encrypted.startsWith("v1.") && encrypted.length <= 4096) { "Invalid encrypted push subscription" }
        try {
            val bytes = Base64.getUrlDecoder().decode(encrypted.substring(3))
            require(bytes.size > 28)
            val plaintext = cipher(Cipher.DECRYPT_MODE, bytes.copyOfRange(0, 12), binding).doFinal(bytes.copyOfRange(12, bytes.size))
            return try {
                DataInputStream(ByteArrayInputStream(plaintext)).use {
                    val result = GuestWebPushSubscription(it.readUTF(), it.readUTF(), it.readUTF())
                    require(it.available() == 0)
                    result
                }
            } finally {
                plaintext.fill(0)
            }
        } catch (_: Exception) {
            throw IllegalArgumentException("Invalid encrypted push subscription")
        }
    }

    private fun cipher(
        mode: Int,
        nonce: ByteArray,
        binding: GuestWebPushBinding,
    ): Cipher =
        Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(mode, secret, GCMParameterSpec(128, nonce))
            val aad =
                ByteArrayOutputStream()
                    .apply {
                        DataOutputStream(this).use {
                            it.writeUTF("guest-web-push:v1")
                            it.writeUTF(binding.accommodationId)
                            it.writeUTF(binding.reservationId)
                            it.writeUTF(binding.deviceSessionId)
                        }
                    }.toByteArray()
            updateAAD(aad)
        }
}
