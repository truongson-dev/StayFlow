package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.ReadRoomTypeQuery
import com.diid.stayflow.property.application.result.RoomTypeResult
import com.diid.stayflow.property.domain.model.RoomType

interface ReadRoomTypeUseCase {
    fun execute(input: ReadRoomTypeQuery): RoomTypeResult
}
