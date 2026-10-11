package com.diid.stayflow.authorization.application.query

data class AuthorizeAdminActionQuery(
    val actor: AuthorizationActorContext,
    val permissionCode: String,
    val lock: Boolean = false,
)

data class InitializeAdminAccessQuery(
    val type: String,
    val id: String,
)

data class AdminPageQuery(
    val page: Int = 0,
    val size: Int = 20,
) {
    fun offset(): Int {
        if (page < 0 || size !in 1..100 ||
            page.toLong() * size > Int.MAX_VALUE
        ) {
            throw com.diid.stayflow.authorization.domain.exception.AuthorizationFailure(
                "INVALID_PAGINATION",
                com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind.INVALID_INPUT,
            )
        }
        return page * size
    }
}
