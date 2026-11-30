package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.ActivateRoomCommand
import com.diid.stayflow.property.application.result.PropertyChallengeResult

interface RequestActivateRoomChallengeUseCase {
    fun execute(input: ActivateRoomCommand): PropertyChallengeResult
}
