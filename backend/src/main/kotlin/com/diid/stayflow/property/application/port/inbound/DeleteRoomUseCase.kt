package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.VerifiedDeleteRoomCommand
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.domain.model.Room

interface DeleteRoomUseCase {
    fun execute(input: VerifiedDeleteRoomCommand): RoomResult
}
