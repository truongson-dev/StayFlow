package com.diid.stayflow.booking.application.command

data class RecordPmsOccupancyCommand(
    val accommodationId: String,
    val roomId: String,
)
