package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.ListRoomsQuery
import com.diid.stayflow.property.application.result.PropertyPage
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.domain.model.Room

interface ListRoomsUseCase {
    fun execute(input: ListRoomsQuery): PropertyPage<RoomResult>
}
