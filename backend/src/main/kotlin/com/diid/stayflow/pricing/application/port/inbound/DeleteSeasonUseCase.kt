package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.command.DeleteSeasonCommand
import com.diid.stayflow.pricing.application.result.SeasonResult

fun interface DeleteSeasonUseCase {
    fun execute(command: DeleteSeasonCommand): SeasonResult
}
