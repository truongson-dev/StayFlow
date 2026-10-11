package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.VerifiedDeleteFloorCommand
import com.diid.stayflow.property.application.result.FloorResult
import com.diid.stayflow.property.domain.model.Floor

interface DeleteFloorUseCase {
    fun execute(input: VerifiedDeleteFloorCommand): FloorResult
}
