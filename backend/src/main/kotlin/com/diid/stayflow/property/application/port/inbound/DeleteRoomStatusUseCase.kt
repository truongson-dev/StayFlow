package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.VerifiedDeleteRoomStatusCommand
import com.diid.stayflow.property.application.result.RoomStatusResult
import com.diid.stayflow.property.domain.model.RoomStatus

interface DeleteRoomStatusUseCase {
    fun execute(input: VerifiedDeleteRoomStatusCommand): RoomStatusResult
}
