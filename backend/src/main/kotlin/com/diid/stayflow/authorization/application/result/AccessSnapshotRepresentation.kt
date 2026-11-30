package com.diid.stayflow.authorization.application.result

import com.diid.stayflow.authorization.domain.model.AccessSnapshot

/** Stable audit/API/OTP representation; sorting and wire keys are deliberately outside the domain. */
fun AccessSnapshot.canonical(): Map<String, List<String>> =
    linkedMapOf(
        "role_codes" to roleCodes.sorted(),
        "permission_codes" to permissionCodes.sorted(),
        "delegatable_permission_codes" to delegatablePermissionCodes.sorted(),
    )
