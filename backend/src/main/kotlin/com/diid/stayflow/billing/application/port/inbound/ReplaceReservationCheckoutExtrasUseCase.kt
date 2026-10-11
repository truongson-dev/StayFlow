package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.ReplaceReservationCheckoutExtrasCommand
import com.diid.stayflow.billing.application.result.FolioBalanceResult

fun interface ReplaceReservationCheckoutExtrasUseCase {
    fun execute(command: ReplaceReservationCheckoutExtrasCommand): FolioBalanceResult
}
