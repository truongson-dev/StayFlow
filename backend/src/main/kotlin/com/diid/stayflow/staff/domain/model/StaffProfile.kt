package com.diid.stayflow.staff.domain.model

import com.diid.stayflow.staff.domain.exception.invalid
import java.time.Instant

class StaffProfile private constructor(
    val id: String,
    val accommodationId: String,
    val email: String,
    val name: String,
    val phone: String?,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || email != normalizeEmail(email) || email.length > 254 || !validEmail(email) ||
            name.isBlank() ||
            name.length > 200 ||
            (phone?.length ?: 0) > 50
        ) {
            invalid("Invalid staff profile")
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
    ): StaffProfile {
        if (normalizeEmail(email) != this.email) requireLoginEmail(normalizeEmail(email))
        val normalizedPhone = phone?.trim()?.takeIf { it.isNotEmpty() }
        requirePhone(normalizedPhone)
        return StaffProfile(
            id,
            accommodationId,
            normalizeEmail(email),
            name.trim(),
            normalizedPhone,
            active,
            createdAt,
            now,
        )
    }

    private fun copy(
        active: Boolean = this.active,
        updatedAt: Instant = this.updatedAt,
    ) = StaffProfile(id, accommodationId, email, name, phone, active, createdAt, updatedAt)

    private fun state() = listOf(id, accommodationId, email, name, phone, active, createdAt, updatedAt)

    override fun equals(other: Any?) = this === other || (other is StaffProfile && state() == other.state())

    override fun hashCode() = state().hashCode()

    companion object {
        fun register(
            id: String,
            accommodationId: String,
            email: String,
            name: String,
            phone: String?,
            now: Instant,
        ): StaffProfile {
            requireLoginEmail(email)
            val normalizedPhone = phone?.trim()?.takeIf { it.isNotEmpty() }
            requirePhone(normalizedPhone)
            return StaffProfile(id, accommodationId, email, name, normalizedPhone, true, now, now)
        }

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            email: String,
            name: String,
            phone: String?,
            active: Boolean,
            createdAt: Instant,
            updatedAt: Instant,
        ) = StaffProfile(id, accommodationId, email, name, phone, active, createdAt, updatedAt)

        fun normalizeEmail(email: String) = email.trim().lowercase(java.util.Locale.ROOT)

        private val TOP_LEVEL = Regex("[a-z]{2,63}|xn--[a-z0-9](?:[a-z0-9-]*[a-z0-9])?")
        private val PHONE = Regex("^[0-9+() .-]*$")

        /**
         * The rule for an address that becomes a sign-in (created or edited): syntax only, `local@domain`, at most 254
         * characters, and a top-level label of letters only (2 to 63) or an `xn--` punycode label. Agency and
         * Authentication keep the same rule, each in its own context. `validEmail` stays the shape of a stored profile,
         * so an account accepted before this rule still loads.
         */
        private fun requireLoginEmail(email: String) {
            if (email.length > 254 || !validEmail(email) || !email.substringAfterLast('.').matches(TOP_LEVEL)) {
                invalid("Invalid staff login email", "STAFF_EMAIL_INVALID", mapOf("field" to "email"))
            }
        }

        private fun requirePhone(phone: String?) {
            if (phone?.matches(PHONE) == false) {
                invalid("Invalid staff phone", "INVALID_INPUT", mapOf("field" to "phone"))
            }
        }

        private fun validEmail(email: String): Boolean {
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
