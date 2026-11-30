package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.VerifiedActivateRoomCommand
import com.diid.stayflow.property.application.result.RoomResult

interface ActivateRoomUseCase {
    fun execute(input: VerifiedActivateRoomCommand): RoomResult
}
