package com.diid.stayflow.task.application.command

data class ReconcileRoomCleaningCommand(
    val accommodationId: String,
    val roomId: String,
    val targetStatus: String,
    val actorType: String,
    val actorId: String,
    val reason: String,
)
