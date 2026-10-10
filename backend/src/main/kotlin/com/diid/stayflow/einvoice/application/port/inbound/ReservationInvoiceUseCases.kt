package com.diid.stayflow.einvoice.application.port.inbound

import com.diid.stayflow.einvoice.application.command.ReservationCheckoutDraftCommand

fun interface QueueReservationCheckoutDraftUseCase {
    fun execute(command: ReservationCheckoutDraftCommand)
}

fun interface ProcessReservationCheckoutDraftsUseCase {
    fun execute(): Int
}
