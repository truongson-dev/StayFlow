package com.diid.stayflow.authorization.application.result

data class StaffAccessResult(
    val staffId: String,
    val accommodationId: String,
    val revision: Long,
    val roleCodes: Set<String>,
    val permissionCodes: Set<String>,
    val delegatablePermissionCodes: Set<String>,
)
