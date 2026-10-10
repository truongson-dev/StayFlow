package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.DeleteRoomCommand
import com.diid.stayflow.property.application.result.PropertyChallengeResult
import com.diid.stayflow.property.domain.model.Room

interface RequestDeleteRoomChallengeUseCase {
    fun execute(input: DeleteRoomCommand): PropertyChallengeResult
}
