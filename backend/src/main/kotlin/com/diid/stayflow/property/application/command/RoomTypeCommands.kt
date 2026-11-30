package com.diid.stayflow.property.application.command
import com.diid.stayflow.property.domain.model.PropertyActor

data class CreateRoomTypeCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val details: RoomTypeDetails,
)

data class UpdateRoomTypeCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val resourceId: String,
    val details: RoomTypeDetails,
)

data class DeleteRoomTypeCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val resourceId: String,
)

data class VerifiedDeleteRoomTypeCommand(
    val action: DeleteRoomTypeCommand,
    val challengeId: String,
    val code: String,
)
