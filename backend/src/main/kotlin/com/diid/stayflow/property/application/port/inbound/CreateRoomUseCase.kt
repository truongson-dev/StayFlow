package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.CreateRoomCommand
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.domain.model.Room

interface CreateRoomUseCase {
    fun execute(input: CreateRoomCommand): RoomResult
}
