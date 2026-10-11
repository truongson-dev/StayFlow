package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.result.RoomContextResult

interface ReadRoomContextUseCase {
    fun execute(roomId: String): RoomContextResult?
}
