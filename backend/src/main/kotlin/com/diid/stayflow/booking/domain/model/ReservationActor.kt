package com.diid.stayflow.booking.domain.model

enum class ReservationActorKind {
    OWNER,
    STAFF,
    GUEST,
}

data class ReservationActor(
    val kind: ReservationActorKind,
    val id: String,
    val accommodationId: String?,
)
