package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.UpdateRoomStatusCommand
import com.diid.stayflow.property.application.result.RoomStatusResult
import com.diid.stayflow.property.domain.model.RoomStatus

interface UpdateRoomStatusUseCase {
    fun execute(input: UpdateRoomStatusCommand): RoomStatusResult
}
