package com.diid.stayflow.authorization.application.query

/** Application boundary identity; adapters map foreign principal types here. */
data class AuthorizationActorContext(
    val type: String,
    val id: String,
    val accommodationId: String? = null,
)
