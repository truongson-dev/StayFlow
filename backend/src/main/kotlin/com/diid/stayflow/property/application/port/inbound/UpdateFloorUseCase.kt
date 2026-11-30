package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.UpdateFloorCommand
import com.diid.stayflow.property.application.result.FloorResult
import com.diid.stayflow.property.domain.model.Floor

interface UpdateFloorUseCase {
    fun execute(input: UpdateFloorCommand): FloorResult
}
