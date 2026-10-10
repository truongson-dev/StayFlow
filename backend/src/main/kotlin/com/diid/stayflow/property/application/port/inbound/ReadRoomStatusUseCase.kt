package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.ReadRoomStatusQuery
import com.diid.stayflow.property.application.result.RoomStatusResult
import com.diid.stayflow.property.domain.model.RoomStatus

interface ReadRoomStatusUseCase {
    fun execute(input: ReadRoomStatusQuery): RoomStatusResult
}
