package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.ReservationChargeCommand
import com.diid.stayflow.billing.application.result.FolioBalanceResult

/** Trusted price quotation handed off atomically by the reservation lifecycle. */
fun interface PriceReservationUseCase {
    fun execute(command: ReservationChargeCommand): FolioBalanceResult
}
