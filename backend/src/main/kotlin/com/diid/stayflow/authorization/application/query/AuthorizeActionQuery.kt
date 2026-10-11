package com.diid.stayflow.authorization.application.query

data class AuthorizeActionQuery(
    val actor: AuthorizationActorContext,
    val permissionCode: String,
    val accommodationId: String? = null,
    val lock: Boolean = false,
)
