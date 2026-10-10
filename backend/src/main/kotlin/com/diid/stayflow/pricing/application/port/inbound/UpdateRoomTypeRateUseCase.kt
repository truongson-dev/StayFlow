package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.command.UpdateRoomTypeRateCommand
import com.diid.stayflow.pricing.application.result.RoomTypeRateResult

fun interface UpdateRoomTypeRateUseCase {
    fun execute(command: UpdateRoomTypeRateCommand): RoomTypeRateResult
}
