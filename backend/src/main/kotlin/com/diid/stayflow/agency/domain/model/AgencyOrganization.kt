package com.diid.stayflow.agency.domain.model

import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.exception.invalid
import java.time.Instant

/** Organization contact details never change a member's sign-in identity. */
class AgencyOrganization(
    val id: String,
    val name: String,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
    val email: String,
    val phone: String? = null,
) {
    init {
        if (id.isBlank() || name != name.trim() || name.isEmpty() || name.length > 200 || updatedAt.isBefore(createdAt) ||
            email != AgencyAccount.normalizeEmail(email) || !AgencyAccount.validEmail(email) || email.length > 254 ||
            phone?.let { it.isBlank() || it != it.trim() || it.length > 50 } == true
        ) {
            invalid("Invalid agency organization")
        }
    }

    fun requireActive() {
        if (!active) conflict("Agency organization is inactive", "AGENCY_ORGANIZATION_INACTIVE")
    }

    fun updateProfile(
        name: String,
        email: String,
        phone: String?,
        now: Instant,
    ) = AgencyOrganization(
        id,
        name.trim(),
        active,
        createdAt,
        now,
        AgencyAccount.normalizeEmail(email),
        phone?.trim()?.takeIf { it.isNotEmpty() },
    )

    fun changeStatus(
        active: Boolean,
        now: Instant,
    ) = AgencyOrganization(id, name, active, createdAt, now, email, phone)
}
