package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.command.CreateSeasonCommand
import com.diid.stayflow.pricing.application.result.SeasonResult

fun interface CreateSeasonUseCase {
    fun execute(command: CreateSeasonCommand): SeasonResult
}
