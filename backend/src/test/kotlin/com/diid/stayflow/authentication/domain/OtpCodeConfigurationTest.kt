package com.diid.stayflow.authentication.domain

import com.diid.stayflow.authentication.domain.model.OtpCodeConfiguration
import com.diid.stayflow.authentication.domain.model.OtpCodeType
import com.diid.stayflow.authentication.domain.service.OtpCodeConfigurationPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class OtpCodeConfigurationTest {
    private val fixed = OtpCodeConfiguration(OtpCodeType.FIXED, "123456")

    @Test fun `all accounts default to random and only the exact configured normalized email is fixed`() {
        val policy = OtpCodeConfigurationPolicy(mapOf("apple.stayflow@gmail.com" to fixed))
        assertEquals(fixed, policy.forEmail(" APPLE.STAYFLOW@gmail.com "))
        for (email in listOf("staff@example.test", "apple.stayflow+review@gmail.com", "applestayflow@gmail.com", "other@gmail.com")) {
            assertEquals(OtpCodeType.RAND, policy.forEmail(email).type)
        }
        assertEquals(OtpCodeType.RAND, OtpCodeConfigurationPolicy().forEmail("apple.stayflow@gmail.com").type)
    }

    @Test fun `explicit random account configuration disables the fixed code`() {
        val policy = OtpCodeConfigurationPolicy(mapOf("apple.stayflow@gmail.com" to OtpCodeConfiguration()))
        assertEquals(OtpCodeType.RAND, policy.forEmail("apple.stayflow@gmail.com").type)
    }

    @Test fun `fixed codes require exactly six ASCII digits and preserve leading zeros`() {
        assertEquals("000123", OtpCodeConfiguration(OtpCodeType.FIXED, "000123").fixedCode)
        for (code in listOf(null, "", "12345", "1234567", "abcdef", "１２３４５６", " 123456")) {
            assertThrows(IllegalArgumentException::class.java) { OtpCodeConfiguration(OtpCodeType.FIXED, code) }
        }
        assertThrows(IllegalArgumentException::class.java) { OtpCodeConfiguration(OtpCodeType.RAND, "123456") }
    }

    @Test fun `conflicting case variants cannot silently replace an account configuration`() {
        assertThrows(IllegalArgumentException::class.java) {
            OtpCodeConfigurationPolicy(mapOf("apple.stayflow@gmail.com" to fixed, "APPLE.STAYFLOW@gmail.com" to OtpCodeConfiguration()))
        }
    }
}
