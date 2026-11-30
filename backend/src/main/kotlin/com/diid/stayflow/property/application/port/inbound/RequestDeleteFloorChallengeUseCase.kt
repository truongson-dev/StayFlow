package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.DeleteFloorCommand
import com.diid.stayflow.property.application.result.PropertyChallengeResult
import com.diid.stayflow.property.domain.model.Floor

interface RequestDeleteFloorChallengeUseCase {
    fun execute(input: DeleteFloorCommand): PropertyChallengeResult
}
