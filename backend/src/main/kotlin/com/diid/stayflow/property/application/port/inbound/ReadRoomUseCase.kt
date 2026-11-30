package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.ReadRoomQuery
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.domain.model.Room

interface ReadRoomUseCase {
    fun execute(input: ReadRoomQuery): RoomResult
}
