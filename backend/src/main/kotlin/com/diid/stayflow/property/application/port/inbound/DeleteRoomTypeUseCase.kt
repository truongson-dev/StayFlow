package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.VerifiedDeleteRoomTypeCommand
import com.diid.stayflow.property.application.result.RoomTypeResult
import com.diid.stayflow.property.domain.model.RoomType

interface DeleteRoomTypeUseCase {
    fun execute(input: VerifiedDeleteRoomTypeCommand): RoomTypeResult
}
