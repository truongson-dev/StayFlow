package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.command.UpdateSeasonCommand
import com.diid.stayflow.pricing.application.result.SeasonResult

fun interface UpdateSeasonUseCase {
    fun execute(command: UpdateSeasonCommand): SeasonResult
}
