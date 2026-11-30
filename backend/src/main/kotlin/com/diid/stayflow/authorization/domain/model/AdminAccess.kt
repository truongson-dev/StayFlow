package com.diid.stayflow.authorization.domain.model

import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import java.time.Instant

enum class AdminActorType {
    ADMIN,
    AGENCY,
}

data class AdminActor(
    val type: AdminActorType,
    val id: String,
)

data class AdminPermission(
    val code: String,
    val domainCode: String,
    val name: String,
    val description: String?,
    val active: Boolean,
)

data class AdminAccess(
    val accountId: String,
    val actor: AdminActor,
    val revision: Long,
    val permissionCodes: Set<String>,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    fun change(
        codes: Set<String>,
        expected: Long,
        now: Instant,
    ): AdminAccess {
        if (revision != expected ||
            revision == Long.MAX_VALUE
        ) {
            throw AuthorizationFailure("ADMIN_ACCESS_REVISION_CONFLICT", AuthorizationFailureKind.CONFLICT)
        }
        return copy(revision = revision + 1, permissionCodes = codes.toSet(), updatedAt = now)
    }
}

data class AdminPermissionTemplate(
    val code: String,
    val name: String,
    val description: String?,
    val active: Boolean,
    val permissionCodes: Set<String>,
    val revision: Long,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class AdminAccessChange(
    val id: String,
    val actorAccountId: String,
    val targetAccountId: String,
    val action: String,
    val before: Set<String>,
    val after: Set<String>,
    val revision: Long,
    val occurredAt: Instant,
)
