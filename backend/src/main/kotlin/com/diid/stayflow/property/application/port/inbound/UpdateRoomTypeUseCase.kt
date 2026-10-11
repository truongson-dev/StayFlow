package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.UpdateRoomTypeCommand
import com.diid.stayflow.property.application.result.RoomTypeResult
import com.diid.stayflow.property.domain.model.RoomType

interface UpdateRoomTypeUseCase {
    fun execute(input: UpdateRoomTypeCommand): RoomTypeResult
}
