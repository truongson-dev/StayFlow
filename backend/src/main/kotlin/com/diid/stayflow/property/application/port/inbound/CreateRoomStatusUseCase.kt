package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.CreateRoomStatusCommand
import com.diid.stayflow.property.application.result.RoomStatusResult
import com.diid.stayflow.property.domain.model.RoomStatus

interface CreateRoomStatusUseCase {
    fun execute(input: CreateRoomStatusCommand): RoomStatusResult
}
