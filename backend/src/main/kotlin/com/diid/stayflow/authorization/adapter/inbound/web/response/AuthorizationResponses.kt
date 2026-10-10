package com.diid.stayflow.authorization.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant

data class PermissionResponse(
    val code: String,
    val domainCode: String,
    val name: String,
    val description: String?,
    val staffAssignable: Boolean,
    val active: Boolean,
)

data class RoleTemplateResponse(
    val code: String,
    val name: String,
    val description: String?,
    val active: Boolean,
    val permissionCodes: Set<String>,
)

data class StaffAccessResponse(
    val staffId: String,
    val accommodationId: String,
    val revision: Long,
    val roleCodes: Set<String>,
    val permissionCodes: Set<String>,
    val delegatablePermissionCodes: Set<String>,
)

data class MyAccessResponse(
    val type: String,
    val id: String,
    val accommodationId: String,
    val revision: Long?,
    val roleCodes: Set<String>,
    val permissionCodes: Set<String>,
    val delegatablePermissionCodes: Set<String>,
    val requiresWorkShiftCodes: Set<String>,
    val subscriptionState: String,
)

data class AuthorizationChallengeResponse(
    val challengeId: String,
)

/** [message] is English developer text derived from the stable [code]; clients translate the code. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AuthorizationFailureResponse(
    val code: String,
    val message: String = code.lowercase().replace('_', ' ').replaceFirstChar(Char::uppercaseChar),
    val params: Map<String, Any>? = null,
)

data class AccessChangeResponse(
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

data class AccessChangePageResponse(
    val items: List<AccessChangeResponse>,
    val nextCursor: String?,
)
