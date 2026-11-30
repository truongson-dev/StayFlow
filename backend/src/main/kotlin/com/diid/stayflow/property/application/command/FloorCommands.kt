package com.diid.stayflow.property.application.command
import com.diid.stayflow.property.domain.model.PropertyActor

data class CreateFloorCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val details: FloorDetails,
)

data class UpdateFloorCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val resourceId: String,
    val details: FloorDetails,
)

data class DeleteFloorCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val resourceId: String,
)

data class VerifiedDeleteFloorCommand(
    val action: DeleteFloorCommand,
    val challengeId: String,
    val code: String,
)
