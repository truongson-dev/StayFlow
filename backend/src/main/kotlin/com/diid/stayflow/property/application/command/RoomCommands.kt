package com.diid.stayflow.property.application.command
import com.diid.stayflow.property.domain.model.PropertyActor

data class CreateRoomCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val details: RoomDetails,
)

data class UpdateRoomCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val resourceId: String,
    val details: RoomDetails,
)

data class DeleteRoomCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val resourceId: String,
)

data class VerifiedDeleteRoomCommand(
    val action: DeleteRoomCommand,
    val challengeId: String,
    val code: String,
)

data class ActivateRoomCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val resourceId: String,
)

data class VerifiedActivateRoomCommand(
    val action: ActivateRoomCommand,
    val challengeId: String?,
    val code: String?,
)
