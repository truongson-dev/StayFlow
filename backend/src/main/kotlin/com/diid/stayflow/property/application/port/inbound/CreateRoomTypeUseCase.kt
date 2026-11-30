package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.CreateRoomTypeCommand
import com.diid.stayflow.property.application.result.RoomTypeResult
import com.diid.stayflow.property.domain.model.RoomType

interface CreateRoomTypeUseCase {
    fun execute(input: CreateRoomTypeCommand): RoomTypeResult
}
