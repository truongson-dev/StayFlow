package com.diid.stayflow.property.application.command
import com.diid.stayflow.property.domain.model.PropertyActor

data class CreateRoomStatusCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val details: RoomStatusDetails,
)

data class UpdateRoomStatusCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val resourceId: String,
    val details: RoomStatusDetails,
)

data class DeleteRoomStatusCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val resourceId: String,
)

data class VerifiedDeleteRoomStatusCommand(
    val action: DeleteRoomStatusCommand,
    val challengeId: String,
    val code: String,
)
