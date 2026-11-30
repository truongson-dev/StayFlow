package com.diid.stayflow.authorization.application.result
import java.time.Instant

data class AdminPermissionResult(
    val code: String,
    val domainCode: String,
    val name: String,
    val description: String?,
    val active: Boolean,
)

data class AdminAccountAccessResult(
    val accountId: String,
    val identityId: String,
    val type: String,
    val email: String?,
    val active: Boolean,
    val revision: Long,
    val permissionCodes: Set<String>,
    /** R7-12: the Admin's display name, so the console names an Admin account by its person, not its email. */
    val name: String? = null,
)

data class AdminTemplateResult(
    val code: String,
    val name: String,
    val description: String?,
    val active: Boolean,
    val permissionCodes: Set<String>,
    val revision: Long,
)

data class AdminAccessChangeResult(
    val id: String,
    val actorAccountId: String,
    val targetAccountId: String,
    val action: String,
    val before: Set<String>,
    val after: Set<String>,
    val revision: Long,
    val occurredAt: Instant,
)

data class AdminPageResult<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)
