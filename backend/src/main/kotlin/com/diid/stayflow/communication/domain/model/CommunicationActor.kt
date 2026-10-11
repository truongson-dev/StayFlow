package com.diid.stayflow.communication.domain.model

enum class CommunicationActorKind {
    OWNER,
    STAFF,
    GUEST,
}

data class CommunicationActor(
    val kind: CommunicationActorKind,
    val id: String,
    val accommodationId: String?,
)
