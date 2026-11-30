package com.diid.stayflow.booking.application.port.inbound
import com.diid.stayflow.booking.application.command.FinalizePmsCheckoutCommand

/** Internal contract: caller holds the room lock and has just persisted OCCUPIED -> DIRTY in the same transaction. */
fun interface FinalizePmsCheckoutUseCase {
    fun execute(command: FinalizePmsCheckoutCommand)
}
