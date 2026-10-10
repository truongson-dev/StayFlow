package com.diid.stayflow.authorization.adapter.inbound.web.request

import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size

data class PermissionChangeRequest(
    @field:Size(max = 100) val permissionCodes: Set<String>,
    @field:Min(0) val expectedRevision: Long,
    val challengeId: String? = null,
    @field:Pattern(regexp = "[0-9]{6}") val code: String? = null,
)

data class RoleChangeRequest(
    @field:Size(max = 100) val roleCodes: Set<String>,
    @field:Min(0) val expectedRevision: Long,
    val challengeId: String? = null,
    @field:Pattern(regexp = "[0-9]{6}") val code: String? = null,
)

data class DelegationChangeRequest(
    @field:Size(max = 100) val delegatablePermissionCodes: Set<String>,
    @field:Min(0) val expectedRevision: Long,
    val challengeId: String? = null,
    @field:Pattern(regexp = "[0-9]{6}") val code: String? = null,
)
