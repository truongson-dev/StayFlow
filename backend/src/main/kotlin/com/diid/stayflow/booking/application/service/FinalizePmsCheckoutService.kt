package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.FinalizePmsCheckoutCommand
import com.diid.stayflow.booking.application.port.inbound.FinalizePmsCheckoutUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import java.time.Clock

class FinalizePmsCheckoutService(
    private val work: ReservationUnitOfWork,
    private val scopes: ReservationScopeReader,
    private val checkout: ReservationCheckout,
    private val clock: Clock,
    private val boundary: ReservationBoundary,
) : FinalizePmsCheckoutUseCase {
    override fun execute(command: FinalizePmsCheckoutCommand) =
        boundary.execute {
            work.execute {
                scopes.require(command.accommodationId, command.roomId, lock = true, available = true)
                checkout.finishPms(command.accommodationId, command.roomId, clock.instant())
            }
        }
}
