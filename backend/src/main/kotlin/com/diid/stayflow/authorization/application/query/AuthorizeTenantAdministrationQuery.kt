package com.diid.stayflow.authorization.application.query

/** Internal tenant authority check; this is not a permission grant or a platform authority. */
data class AuthorizeTenantAdministrationQuery(
    val actor: AuthorizationActorContext,
    val accommodationId: String,
    val lock: Boolean = false,
)
