package com.diid.stayflow.authentication.application.port.outbound

data class IdentityPermissionSnapshot(
    val roleCodes: Set<String>,
    val permissionCodes: Set<String>,
)

fun interface IdentityPermissions {
    fun read(
        staffId: String,
        accommodationId: String,
    ): IdentityPermissionSnapshot
}
