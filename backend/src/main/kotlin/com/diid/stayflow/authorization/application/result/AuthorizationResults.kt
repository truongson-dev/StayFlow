package com.diid.stayflow.authorization.application.result

import java.time.Instant

data class PermissionResult(
    val code: String,
    val domainCode: String,
    val name: String,
    val description: String?,
    val staffAssignable: Boolean,
    val active: Boolean,
)

data class RoleTemplateResult(
    val code: String,
    val name: String,
    val description: String?,
    val active: Boolean,
    val permissionCodes: Set<String>,
)

data class MyAccessResult(
    val type: String,
    val id: String,
    val accommodationId: String,
    val revision: Long?,
    val roleCodes: Set<String>,
    val permissionCodes: Set<String>,
    val delegatablePermissionCodes: Set<String>,
    val requiresWorkShiftCodes: Set<String> = emptySet(),
    val subscriptionState: String,
)

data class AccessChangeResult(
    val id: String,
    val accommodationId: String,
    val targetStaffId: String,
    val actorType: String,
    val actorId: String,
    val action: String,
    val beforeState: Map<String, List<String>>,
    val afterState: Map<String, List<String>>,
    val revision: Long,
    val occurredAt: Instant,
)

data class AccessChangePageResult(
    val items: List<AccessChangeResult>,
    val nextCursor: String?,
)
