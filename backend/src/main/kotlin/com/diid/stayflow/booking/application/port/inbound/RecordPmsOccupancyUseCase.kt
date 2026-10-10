package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.RecordPmsOccupancyCommand

/** Internal: caller holds the room lock and has observed OCCUPIED in the same transaction. */
fun interface RecordPmsOccupancyUseCase {
    fun execute(command: RecordPmsOccupancyCommand)
}
