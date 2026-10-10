package com.diid.stayflow.agency.domain.model

import com.diid.stayflow.agency.domain.exception.invalid
import java.time.Instant

class AgencyAccount private constructor(
    val id: String,
    val email: String,
    val name: String,
    val phone: String?,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        if (id.isBlank() || email != normalizeEmail(email) || email.length > 254 || !validEmail(email) || name.isBlank() ||
            name.length > 200 ||
            (phone?.length ?: 0) > 50
        ) {
            invalid("Invalid agency account")
        }
    }

    fun changeStatus(
        active: Boolean,
        now: Instant,
    ) = copy(active = active, updatedAt = now)

    fun updateProfile(
        name: String,
        email: String,
        phone: String?,
        now: Instant,
    ): AgencyAccount {
        if (normalizeEmail(email) != this.email) requireLoginEmail(normalizeEmail(email))
        return AgencyAccount(id, normalizeEmail(email), name.trim(), phone?.trim()?.takeIf { it.isNotEmpty() }, active, createdAt, now)
    }

    private fun copy(
        active: Boolean = this.active,
        updatedAt: Instant = this.updatedAt,
    ) = AgencyAccount(id, email, name, phone, active, createdAt, updatedAt)

    private fun state() = listOf(id, email, name, phone, active, createdAt, updatedAt)

    override fun equals(other: Any?) = this === other || (other is AgencyAccount && state() == other.state())

    override fun hashCode() = state().hashCode()

    companion object {
        fun register(
            id: String,
            email: String,
            name: String,
            phone: String?,
            now: Instant,
        ): AgencyAccount {
            requireLoginEmail(normalizeEmail(email))
            return AgencyAccount(id, normalizeEmail(email), name.trim(), phone?.trim()?.takeIf { it.isNotEmpty() }, true, now, now)
        }

        internal fun rehydrate(
            id: String,
            email: String,
            name: String,
            phone: String?,
            active: Boolean,
            createdAt: Instant,
            updatedAt: Instant,
        ) = AgencyAccount(id, email, name, phone, active, createdAt, updatedAt)

        fun normalizeEmail(email: String) = email.trim().lowercase(java.util.Locale.ROOT)

        private val TOP_LEVEL = Regex("[a-z]{2,63}|xn--[a-z0-9](?:[a-z0-9-]*[a-z0-9])?")

        /**
         * The rule for an address that becomes a sign-in (created or edited): syntax only, `local@domain`, at most 254
         * characters, and a top-level label of letters only (2 to 63) or an `xn--` punycode label. Staff and
         * Authentication keep the same rule, each in its own context. `validEmail` stays the shape of a stored account
         * and of an organization's contact address, so what was accepted before this rule still loads.
         */
        private fun requireLoginEmail(email: String) {
            if (email.length > 254 || !validEmail(email) || !email.substringAfterLast('.').matches(TOP_LEVEL)) {
                invalid("Invalid agency login email", "AGENCY_EMAIL_INVALID", mapOf("field" to "email"))
            }
        }

        fun validEmail(email: String): Boolean {
            val parts = email.split('@')
            if (parts.size != 2 || parts[0].length !in 1..64 ||
                parts[0].split('.').any { !it.matches(Regex("[a-z0-9!#$%&'*+/=?^_`{|}~-]+")) }
            ) {
                return false
            }
            val labels = parts[1].split('.')
            return labels.size >= 2 && labels.all { it.length in 1..63 && it.matches(Regex("[a-z0-9](?:[a-z0-9-]*[a-z0-9])?")) }
        }
    }
}
