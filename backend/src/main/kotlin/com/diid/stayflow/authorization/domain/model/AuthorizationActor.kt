package com.diid.stayflow.authorization.domain.model

enum class AuthorizationActorType {
    OWNER,
    STAFF,
    GUEST,
}

data class AuthorizationActor(
    val type: AuthorizationActorType,
    val id: String,
    val accommodationId: String? = null,
)
