package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.UpdateRoomCommand
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.domain.model.Room

interface UpdateRoomUseCase {
    fun execute(input: UpdateRoomCommand): RoomResult
}
