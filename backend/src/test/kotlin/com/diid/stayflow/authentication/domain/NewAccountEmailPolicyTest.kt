package com.diid.stayflow.authentication.domain

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import com.diid.stayflow.shared.testing.LoginEmailCases
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class NewAccountEmailPolicyTest {
    private val policy = CredentialPolicy()

    @Test fun `every shared case is accepted or refused as written when an account is created`() {
        assertTrue(LoginEmailCases.accepted.isNotEmpty() && LoginEmailCases.refused.isNotEmpty())
        for (email in LoginEmailCases.accepted) policy.requireNewAccountEmail(email)
        for (email in LoginEmailCases.refused) {
            val failure = assertThrows(IdentityAuthenticationException::class.java) { policy.requireNewAccountEmail(email) }
            assertEquals(CredentialPolicy.INVALID_EMAIL, failure.code, email)
        }
    }

    @Test fun `sign-in keeps the lenient normalization so an account created earlier still signs in`() {
        assertEquals("legacy@hotel.123", policy.normalizeEmail("  Legacy@Hotel.123 "))
    }
}
