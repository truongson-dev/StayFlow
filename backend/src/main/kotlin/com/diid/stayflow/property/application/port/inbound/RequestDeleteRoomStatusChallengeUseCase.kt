package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.DeleteRoomStatusCommand
import com.diid.stayflow.property.application.result.PropertyChallengeResult
import com.diid.stayflow.property.domain.model.RoomStatus

interface RequestDeleteRoomStatusChallengeUseCase {
    fun execute(input: DeleteRoomStatusCommand): PropertyChallengeResult
}
