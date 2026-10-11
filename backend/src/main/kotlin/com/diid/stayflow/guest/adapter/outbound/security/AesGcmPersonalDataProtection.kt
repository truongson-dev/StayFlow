package com.diid.stayflow.guest.adapter.outbound.security

import com.diid.stayflow.guest.application.port.outbound.CheckinSubmissionProtection
import com.diid.stayflow.guest.application.port.outbound.GuestProtectionUnavailable
import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.domain.model.DocumentKey
import com.diid.stayflow.guest.domain.model.GuestContact
import com.diid.stayflow.guest.domain.model.PersonalData
import com.diid.stayflow.guest.domain.model.SealedPersonalData
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.security.GeneralSecurityException
import java.security.SecureRandom
import java.time.LocalDate
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * AES-256-GCM with a random 96-bit nonce and AAD `accommodationId|identityId`, so a ciphertext cannot be moved to
 * another row. New data is sealed with the active key; retired keys only decrypt rows written before a rotation.
 * The identity hash uses its own HMAC-SHA256 key so rotating the encryption key keeps returning guests recognizable.
 * Missing keys fail closed; neither plaintext nor key material ever reaches logs or exception messages.
 */
class AesGcmPersonalDataProtection(
    private val keys: GuestDataProtectionKeys,
) : PersonalDataProtection,
    CheckinSubmissionProtection {
    private val random = SecureRandom()
    private val json = ObjectMapper()

    override fun sealSubmissionToken(
        accommodationId: String,
        requestHash: String,
        token: String,
    ): SealedPersonalData = sealPayload(accommodationId, "submission:$requestHash", json.createObjectNode().put("token", token))

    override fun openSubmissionToken(
        accommodationId: String,
        requestHash: String,
        sealed: SealedPersonalData,
    ): String = requireNotNull(openPayload(accommodationId, "submission:$requestHash", sealed)["token"]?.asText())

    override fun seal(
        accommodationId: String,
        identityId: String,
        data: PersonalData,
    ): SealedPersonalData = sealPayload(accommodationId, identityId, payload(data))

    override fun open(
        accommodationId: String,
        identityId: String,
        sealed: SealedPersonalData,
    ): PersonalData = data(openPayload(accommodationId, identityId, sealed))

    override fun sealContact(
        accommodationId: String,
        guestId: String,
        contact: GuestContact,
    ): SealedPersonalData =
        sealPayload(
            accommodationId,
            guestId,
            json.createObjectNode().apply {
                put("fullName", contact.fullName)
                put("phone", contact.phone)
                put("email", contact.email)
                put("note", contact.note)
            },
        )

    override fun openContact(
        accommodationId: String,
        guestId: String,
        sealed: SealedPersonalData,
    ): GuestContact {
        val node = openPayload(accommodationId, guestId, sealed)

        fun text(name: String): String? = node[name]?.takeUnless { it.isNull }?.asText()
        return GuestContact(requireNotNull(text("fullName")), text("phone"), text("email"), text("note"))
    }

    override fun contactHash(
        accommodationId: String,
        field: String,
        value: String,
    ): String {
        val key = keys.hash ?: unavailable()
        val mac = Mac.getInstance(HMAC).apply { init(SecretKeySpec(key, HMAC)) }
        return mac
            .doFinal("$accommodationId|contact|$field|$value".toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
    }

    private fun sealPayload(
        accommodationId: String,
        identityId: String,
        payload: JsonNode,
    ): SealedPersonalData {
        val (keyId, key) = keys.active ?: unavailable()
        val nonce = ByteArray(NONCE_BYTES).also(random::nextBytes)
        val cipher = cipher(Cipher.ENCRYPT_MODE, key, nonce, accommodationId, identityId)
        val sealed = cipher.doFinal(json.writeValueAsBytes(payload))
        return SealedPersonalData(keyId, BASE64.encodeToString(nonce), BASE64.encodeToString(sealed))
    }

    private fun openPayload(
        accommodationId: String,
        identityId: String,
        sealed: SealedPersonalData,
    ): JsonNode {
        val key = keys.decryption[sealed.keyId] ?: unavailable()
        val plain =
            try {
                val nonce = Base64.getDecoder().decode(sealed.nonce)
                cipher(Cipher.DECRYPT_MODE, key, nonce, accommodationId, identityId).doFinal(Base64.getDecoder().decode(sealed.ciphertext))
            } catch (failure: GeneralSecurityException) {
                throw GuestProtectionUnavailable("Identity payload cannot be decrypted", failure)
            } catch (failure: IllegalArgumentException) {
                throw GuestProtectionUnavailable("Identity payload is malformed", failure)
            }
        return json.readTree(plain)
    }

    override fun identityHash(
        accommodationId: String,
        document: DocumentKey,
    ): String {
        val key = keys.hash ?: unavailable()
        val mac = Mac.getInstance(HMAC).apply { init(SecretKeySpec(key, HMAC)) }
        val digest = mac.doFinal("$accommodationId|${document.documentType}|${document.documentNumber}".toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    private fun cipher(
        mode: Int,
        key: ByteArray,
        nonce: ByteArray,
        accommodationId: String,
        identityId: String,
    ): Cipher =
        Cipher.getInstance(TRANSFORMATION).apply {
            init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, nonce))
            updateAAD("$accommodationId|$identityId".toByteArray(Charsets.UTF_8))
        }

    private fun payload(data: PersonalData) =
        json.createObjectNode().apply {
            put("fullName", data.fullName)
            put("dateOfBirth", data.dateOfBirth?.toString())
            put("documentType", data.documentType)
            put("documentNumber", data.documentNumber)
            put("phone", data.phone)
            put("email", data.email)
            put("address", data.address)
            put("relation", data.relation)
            put("stayPurpose", data.stayPurpose)
            put("stayPurposeDetail", data.stayPurposeDetail)
        }

    private fun data(node: JsonNode): PersonalData {
        fun text(name: String): String? = node[name]?.takeUnless { it.isNull }?.asText()
        return PersonalData(
            requireNotNull(text("fullName")),
            text("dateOfBirth")?.let(LocalDate::parse),
            text("documentType"),
            text("documentNumber"),
            text("phone"),
            text("email"),
            requireNotNull(text("address")),
            text("relation"),
            text("stayPurpose"),
            text("stayPurposeDetail"),
        )
    }

    private fun unavailable(): Nothing = throw GuestProtectionUnavailable("Guest data protection keys are not configured")

    private companion object {
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val HMAC = "HmacSHA256"
        const val NONCE_BYTES = 12
        const val TAG_BITS = 128
        val BASE64: Base64.Encoder = Base64.getEncoder()
    }
}
