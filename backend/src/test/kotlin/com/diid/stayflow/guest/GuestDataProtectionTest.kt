package com.diid.stayflow.guest

import com.diid.stayflow.guest.adapter.outbound.security.AesGcmPersonalDataProtection
import com.diid.stayflow.guest.adapter.outbound.security.GuestDataProtectionKeys
import com.diid.stayflow.guest.adapter.outbound.security.SecureCheckinGroupSecrets
import com.diid.stayflow.guest.application.port.outbound.GuestProtectionUnavailable
import com.diid.stayflow.guest.domain.model.DocumentKey
import com.diid.stayflow.guest.domain.model.GuestContact
import com.diid.stayflow.guest.domain.model.PersonalData
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.util.Base64

class GuestDataProtectionTest {
    private fun key(seed: Int) = Base64.getEncoder().encodeToString(ByteArray(32) { seed.toByte() })

    private val data =
        PersonalData(
            "Nguyen Van A",
            LocalDate.parse("1990-01-02"),
            "cccd",
            "012345678901",
            null,
            null,
            "12 Tran Phu",
            null,
            "medical_treatment",
        )

    @Test fun `replay credential encryption is bound to its hotel and request and survives key rotation`() {
        val before = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k1", key(1), "", key(9)))
        val sealed = before.sealSubmissionToken("hotel-a", "request-a", "synthetic-credential")
        assertEquals("synthetic-credential", before.openSubmissionToken("hotel-a", "request-a", sealed))
        assertThrows(GuestProtectionUnavailable::class.java) { before.openSubmissionToken("hotel-b", "request-a", sealed) }
        assertThrows(GuestProtectionUnavailable::class.java) { before.openSubmissionToken("hotel-a", "request-b", sealed) }
        val after = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k2", key(2), "k1=${key(1)}", key(9)))
        assertEquals("synthetic-credential", after.openSubmissionToken("hotel-a", "request-a", sealed))
    }

    @Test fun `sealed data opens only for the same accommodation and identity`() {
        val protection = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k1", key(1), "", key(9)))
        val sealed = protection.seal("hotel-a", "identity-1", data)
        assertEquals("k1", sealed.keyId)
        assertFalse(String(Base64.getDecoder().decode(sealed.ciphertext)).contains("Nguyen"))
        assertEquals(data, protection.open("hotel-a", "identity-1", sealed))
        assertThrows(GuestProtectionUnavailable::class.java) { protection.open("hotel-b", "identity-1", sealed) }
        assertThrows(GuestProtectionUnavailable::class.java) { protection.open("hotel-a", "identity-2", sealed) }
    }

    @Test fun `historical ciphertext with no detailed reason remains readable without inventing one`() {
        val nonce = ByteArray(12) { it.toByte() }
        val historical =
            """
            {"fullName":"Nguyen Van A","dateOfBirth":"1990-01-02","documentType":"cccd",
             "documentNumber":"012345678901","phone":null,"email":null,"address":"12 Tran Phu",
             "relation":null,"stayPurpose":"other"}
            """.trimIndent()
        val cipher = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(
            javax.crypto.Cipher.ENCRYPT_MODE,
            javax.crypto.spec.SecretKeySpec(Base64.getDecoder().decode(key(1)), "AES"),
            javax.crypto.spec.GCMParameterSpec(128, nonce),
        )
        cipher.updateAAD("hotel-a|identity-1".toByteArray(Charsets.UTF_8))
        val sealed =
            com.diid.stayflow.guest.domain.model.SealedPersonalData(
                "k1",
                Base64.getEncoder().encodeToString(nonce),
                Base64.getEncoder().encodeToString(cipher.doFinal(historical.toByteArray(Charsets.UTF_8))),
            )
        val protection = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k2", key(2), "k1=${key(1)}", key(9)))
        val opened = protection.open("hotel-a", "identity-1", sealed)
        assertEquals("other", opened.stayPurpose)
        org.junit.jupiter.api.Assertions
            .assertNull(opened.stayPurposeDetail)
        assertEquals("012345678901", opened.documentNumber)
    }

    @Test fun `detailed stay reasons remain inside identity encryption and survive key rotation`() {
        val privateData = data.copy(stayPurpose = "other", stayPurposeDetail = "Tham gia sự kiện cộng đồng")
        val before = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k1", key(1), "", key(9)))
        val sealed = before.seal("hotel-a", "identity-1", privateData)
        assertFalse(String(Base64.getDecoder().decode(sealed.ciphertext)).contains("sự kiện"))
        val after = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k2", key(2), "k1=${key(1)}", key(9)))
        assertEquals(privateData, after.open("hotel-a", "identity-1", sealed))
    }

    @Test fun `retired keys still open data sealed before a rotation`() {
        val before = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k1", key(1), "", key(9)))
        val sealed = before.seal("hotel-a", "identity-1", data)
        val after = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k2", key(2), "k1=${key(1)}", key(9)))
        assertEquals(data, after.open("hotel-a", "identity-1", sealed))
        assertEquals("k2", after.seal("hotel-a", "identity-1", data).keyId)
        val forgotten = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k2", key(2), "", key(9)))
        assertThrows(GuestProtectionUnavailable::class.java) { forgotten.open("hotel-a", "identity-1", sealed) }
    }

    @Test fun `profile contacts round trip with unique nonces and reject tampering or relocation`() {
        val protection = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k1", key(1), "", key(9)))
        val contact = GuestContact("Nguyễn An", "+84912345678", "guest@example.test", "Private note")
        val first = protection.sealContact("hotel-a", "guest-a", contact)
        val second = protection.sealContact("hotel-a", "guest-a", contact)
        assertEquals(12, Base64.getDecoder().decode(first.nonce).size)
        assertNotEquals(first.nonce, second.nonce)
        assertNotEquals(first.ciphertext, second.ciphertext)
        assertEquals(contact, protection.openContact("hotel-a", "guest-a", first))
        assertThrows(GuestProtectionUnavailable::class.java) { protection.openContact("hotel-b", "guest-a", first) }
        assertThrows(GuestProtectionUnavailable::class.java) { protection.openContact("hotel-a", "guest-b", first) }
        val altered = Base64.getDecoder().decode(first.ciphertext).also { it[0] = (it[0].toInt() xor 1).toByte() }
        assertThrows(GuestProtectionUnavailable::class.java) {
            protection.openContact("hotel-a", "guest-a", first.copy(ciphertext = Base64.getEncoder().encodeToString(altered)))
        }
        assertThrows(GuestProtectionUnavailable::class.java) {
            protection.openContact("hotel-a", "guest-a", first.copy(nonce = second.nonce))
        }
    }

    @Test fun `contact lookup hashes isolate tenant field and key`() {
        val protection = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k1", key(1), "", key(9)))
        val hash = protection.contactHash("hotel-a", "email", "guest@example.test")
        assertEquals(hash, protection.contactHash("hotel-a", "email", "guest@example.test"))
        assertNotEquals(hash, protection.contactHash("hotel-b", "email", "guest@example.test"))
        assertNotEquals(hash, protection.contactHash("hotel-a", "phone", "guest@example.test"))
        val rotated = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k1", key(1), "", key(8)))
        assertNotEquals(hash, rotated.contactHash("hotel-a", "email", "guest@example.test"))
    }

    @Test fun `identity hash is keyed and scoped to the accommodation`() {
        val protection = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k1", key(1), "", key(9)))
        val document = DocumentKey("cccd", "012345678901")
        val hash = protection.identityHash("hotel-a", document)
        assertTrue(Regex("^[0-9a-f]{64}$").matches(hash))
        assertEquals(hash, protection.identityHash("hotel-a", document))
        assertNotEquals(hash, protection.identityHash("hotel-b", document))
        val rekeyed = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("k1", key(1), "", key(8)))
        assertNotEquals(hash, rekeyed.identityHash("hotel-a", document))
    }

    @Test fun `missing keys fail closed and malformed keys fail startup`() {
        val empty = AesGcmPersonalDataProtection(GuestDataProtectionKeys.parse("", "", "", ""))
        assertThrows(GuestProtectionUnavailable::class.java) { empty.seal("hotel-a", "identity-1", data) }
        assertThrows(GuestProtectionUnavailable::class.java) { empty.identityHash("hotel-a", DocumentKey("cccd", "1")) }
        assertThrows(IllegalArgumentException::class.java) { GuestDataProtectionKeys.parse("k1", "", "", "") }
        assertThrows(IllegalArgumentException::class.java) { GuestDataProtectionKeys.parse("k1", key(1).take(10), "", "") }
        assertThrows(IllegalArgumentException::class.java) { GuestDataProtectionKeys.parse("bad id", key(1), "", "") }
        assertThrows(IllegalArgumentException::class.java) { GuestDataProtectionKeys.parse("k1", key(1), "k1=${key(2)}", "") }
        assertThrows(IllegalStateException::class.java) { GuestDataProtectionKeys.parse("k1", "!!!", "", "") }
    }

    @Test fun `group secrets use the contract alphabet and store only a digest`() {
        val secrets = SecureCheckinGroupSecrets()
        assertTrue(Regex("^[A-Z0-9]{6}$").matches(secrets.newCode()))
        val token = secrets.newToken()
        assertEquals(43, token.length)
        assertTrue(Regex("^[0-9a-f]{64}$").matches(secrets.hash(token)))
        assertNotEquals(token, secrets.hash(token))
    }
}
