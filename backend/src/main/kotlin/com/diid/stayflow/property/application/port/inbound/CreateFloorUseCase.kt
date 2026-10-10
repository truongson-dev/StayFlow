package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.CreateFloorCommand
import com.diid.stayflow.property.application.result.FloorResult
import com.diid.stayflow.property.domain.model.Floor

interface CreateFloorUseCase {
    fun execute(input: CreateFloorCommand): FloorResult
}
