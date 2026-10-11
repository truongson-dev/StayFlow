package com.diid.stayflow.property.application.command

/** Creates the floor when [resourceId] is null, otherwise updates that floor; always as the signed-in caller. */
data class UpsertFloorCommand(
    val accommodationId: String,
    val resourceId: String?,
    val details: FloorDetails,
)

data class UpsertRoomTypeCommand(
    val accommodationId: String,
    val resourceId: String?,
    val details: RoomTypeDetails,
)

data class UpsertRoomCommand(
    val accommodationId: String,
    val resourceId: String?,
    val details: RoomDetails,
)
