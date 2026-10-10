package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.command.SendCheckinHandoffCommand
import com.diid.stayflow.guest.application.command.SubscribeCheckinHandoffsCommand
import com.diid.stayflow.guest.application.port.outbound.CheckinHandoffSink
import com.diid.stayflow.guest.application.result.CheckinHandoffResult

fun interface SendCheckinHandoffUseCase {
    fun execute(command: SendCheckinHandoffCommand): CheckinHandoffResult
}

fun interface SubscribeCheckinHandoffsUseCase {
    fun execute(
        command: SubscribeCheckinHandoffsCommand,
        sink: CheckinHandoffSink,
    )
}

fun interface PulseCheckinHandoffsUseCase {
    fun execute()
}
