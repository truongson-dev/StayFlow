package com.diid.stayflow.authentication.domain.service

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.SubjectType
import java.util.Locale

/**
 * Shared credential input rules, independent of HTTP validation.
 * The password limits are implementation choices, not constraints inferred from the ERD.
 */
class CredentialPolicy {
    /** Canonical lock key; business input validation still belongs to the calling use case. */
    fun emailKey(value: String): String = value.trim().lowercase(Locale.ROOT)

    fun normalizeEmail(value: String): String {
        val email = emailKey(value)
        if (email.length !in 3..254 || !email.contains('@')) invalidInput()
        return email
    }

    /**
     * The rule for the address of a new sign-in account: syntax only, `local@domain`, at most 254 characters, and a
     * top-level label of letters only (2 to 63) or an `xn--` punycode label. Staff and Agency keep the same rule, each
     * in its own context. Sign-in keeps the lenient [normalizeEmail], so an account created earlier still signs in.
     */
    fun requireNewAccountEmail(normalizedEmail: String) {
        val parts = normalizedEmail.split('@')
        if (normalizedEmail.length > 254 || parts.size != 2 || parts[0].length !in 1..64 ||
            parts[0].split('.').any { !it.matches(LOCAL_ATOM) }
        ) {
            invalidEmail()
        }
        val labels = parts[1].split('.')
        if (labels.size < 2 || labels.any { it.length !in 1..63 || !it.matches(LABEL) } || !labels.last().matches(TOP_LEVEL)) {
            invalidEmail()
        }
    }

    fun accountType(
        type: String,
        accommodationId: String?,
    ): SubjectType {
        val subjectType = SubjectType.entries.find { it.name == type } ?: invalidInput()
        when (subjectType) {
            SubjectType.STAFF -> Unit

            // Legacy scope is accepted but never selects the account; email is globally unique.
            SubjectType.OWNER, SubjectType.AGENCY, SubjectType.ADMIN -> if (accommodationId != null) invalidInput()

            SubjectType.GUEST -> invalidInput()
        }
        return subjectType
    }

    /** HOTEL is an input routing mode only, never an identity or database subject type. */
    fun requireHotelScope(accommodationId: String?) {
        if (accommodationId != null) invalidInput()
    }

    fun requireSignInPassword(password: String) {
        if (password.length !in 1..128) invalidInput()
    }

    fun requireNewPassword(password: String) {
        if (password.length !in 6..128 || password.none { it.isLetter() } ||
            password.none { it in '0'..'9' }
        ) {
            throw IdentityAuthenticationException("INVALID_PASSWORD")
        }
    }

    fun requireStaffScope(accommodationId: String) {
        if (accommodationId.isBlank()) invalidInput()
    }

    private fun invalidInput(): Nothing = throw IdentityAuthenticationException("INVALID_INPUT")

    private fun invalidEmail(): Nothing = throw IdentityAuthenticationException(INVALID_EMAIL)

    companion object {
        const val INVALID_EMAIL = "INVALID_EMAIL"
        private val LOCAL_ATOM = Regex("[a-z0-9!#$%&'*+/=?^_`{|}~-]+")
        private val LABEL = Regex("[a-z0-9](?:[a-z0-9-]*[a-z0-9])?")
        private val TOP_LEVEL = Regex("[a-z]{2,63}|xn--[a-z0-9](?:[a-z0-9-]*[a-z0-9])?")
    }
}
