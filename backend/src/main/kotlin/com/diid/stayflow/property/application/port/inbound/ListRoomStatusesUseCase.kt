package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.ListRoomStatusesQuery
import com.diid.stayflow.property.application.result.PropertyPage
import com.diid.stayflow.property.application.result.RoomStatusResult
import com.diid.stayflow.property.domain.model.RoomStatus

interface ListRoomStatusesUseCase {
    fun execute(input: ListRoomStatusesQuery): PropertyPage<RoomStatusResult>
}
