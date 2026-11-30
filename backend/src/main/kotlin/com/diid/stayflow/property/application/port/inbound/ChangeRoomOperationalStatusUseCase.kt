package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.command.ChangeRoomOperationalStatusCommand
import com.diid.stayflow.property.application.result.RoomResult

fun interface ChangeRoomOperationalStatusUseCase {
    fun execute(command: ChangeRoomOperationalStatusCommand): RoomResult
}
