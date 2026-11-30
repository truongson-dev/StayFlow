package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.CheckinGroupTokenCommand
import com.diid.stayflow.guest.application.result.CheckinGroupResult

fun interface ReadOwnCheckinGroupUseCase {
    fun execute(command: CheckinGroupTokenCommand): CheckinGroupResult
}
