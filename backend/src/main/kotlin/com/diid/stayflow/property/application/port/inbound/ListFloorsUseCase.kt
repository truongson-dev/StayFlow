package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.ListFloorsQuery
import com.diid.stayflow.property.application.result.FloorResult
import com.diid.stayflow.property.application.result.PropertyPage
import com.diid.stayflow.property.domain.model.Floor

interface ListFloorsUseCase {
    fun execute(input: ListFloorsQuery): PropertyPage<FloorResult>
}
