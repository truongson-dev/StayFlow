package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.ListRoomTypesQuery
import com.diid.stayflow.property.application.result.PropertyPage
import com.diid.stayflow.property.application.result.RoomTypeResult
import com.diid.stayflow.property.domain.model.RoomType

interface ListRoomTypesUseCase {
    fun execute(input: ListRoomTypesQuery): PropertyPage<RoomTypeResult>
}
