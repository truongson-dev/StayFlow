package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.ReadFloorQuery
import com.diid.stayflow.property.application.result.FloorResult
import com.diid.stayflow.property.domain.model.Floor

interface ReadFloorUseCase {
    fun execute(input: ReadFloorQuery): FloorResult
}
