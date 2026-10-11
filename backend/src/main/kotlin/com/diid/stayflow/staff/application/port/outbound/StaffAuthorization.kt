package com.diid.stayflow.staff.application.port.outbound

data class InitialStaffAccess(
    val roleCodes: Set<String>,
    val permissionCodes: Set<String>,
    val snapshot: String,
)

interface StaffAuthorization {
    fun require(
        actor: StaffActor,
        scope: String,
        permission: String,
        lock: Boolean = false,
    )

    fun preview(
        scope: String,
        roleCode: String,
    ): InitialStaffAccess

    fun initialize(
        scope: String,
        staffId: String,
        roleCode: String,
        snapshot: String,
    )
}
