package com.diid.stayflow.authorization.adapter.inbound.web.response
import java.time.Instant

data class AdminPermissionResponse(
    val code: String,
    val domainCode: String,
    val name: String,
    val description: String?,
    val active: Boolean,
)

data class AdminAccountAccessResponse(
    val accountId: String,
    val identityId: String,
    val type: String,
    val email: String?,
    val active: Boolean,
    val revision: Long,
    val permissionCodes: Set<String>,
    /** Display name of an Admin account; null for an Agency account (named by the Agency directory). */
    val name: String?,
)

data class AdminTemplateResponse(
    val code: String,
    val name: String,
    val description: String?,
    val active: Boolean,
    val permissionCodes: Set<String>,
    val revision: Long,
)

data class AdminAccessChangeResponse(
    val id: String,
    val actorAccountId: String,
    val targetAccountId: String,
    val action: String,
    val before: Set<String>,
    val after: Set<String>,
    val revision: Long,
    val occurredAt: Instant,
)

data class AdminPageResponse<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)
