package com.diid.stayflow.authentication.application.port.outbound

data class StaffIdentityProfile(
    val id: String,
    val accommodationId: String,
    val email: String,
    val name: String,
    val active: Boolean,
    val phone: String? = null,
)

interface StaffIdentityProfiles {
    fun find(
        accommodationId: String?,
        staffId: String? = null,
        email: String? = null,
        lock: Boolean = false,
    ): StaffIdentityProfile?
}
