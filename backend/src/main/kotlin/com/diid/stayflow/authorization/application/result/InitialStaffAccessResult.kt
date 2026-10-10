package com.diid.stayflow.authorization.application.result

data class InitialStaffAccessResult(
    val roleCodes: Set<String>,
    val permissionCodes: Set<String>,
    val snapshot: String,
)
