package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.outbound.CheckoutPayments
import com.diid.stayflow.analytic.domain.model.CheckoutDesk
import com.diid.stayflow.analytic.domain.model.CheckoutMoney
import com.diid.stayflow.analytic.domain.model.CheckoutProcess
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.model.ProcessStep
import com.diid.stayflow.analytic.domain.model.TimedProcessStep
import java.time.Instant

/**
 * What the business already settled stands first, so the desk's step finds the token where the desk means it to be:
 * - the payment step is shown while the charges summary waits again (back, close, reopen on payment): the charges as
 *   they stand are accepted ([CheckoutDesk.chargesAccepted]);
 * - the desk ticks the key as returned while the case still waits at the invoice step: the folio was settled (the print
 *   and the payments are facts StayFlow holds), so the settlement is drawn first, each step at the moment it happened, and
 *   the key tick then finds the key task due ([CheckoutDesk.settled]).
 */
class CheckoutStepPreparation(
    private val payments: CheckoutPayments,
) : ProcessStepPreparation {
    override val processId: String = CheckoutProcess.ID

    override fun before(
        history: List<ProcessEvent>,
        step: ProcessStep,
        at: Instant,
    ): List<TimedProcessStep> {
        if (step.lifecycle != ProcessLifecycle.START) return emptyList()
        val desk = CheckoutDesk(history)
        return when (step.elementId) {
            CheckoutProcess.PRINT_INVOICE -> desk.chargesAccepted(at)
            CheckoutProcess.RETURN_KEY -> settlement(history, desk, at)
            else -> emptyList()
        }
    }

    private fun settlement(
        history: List<ProcessEvent>,
        desk: CheckoutDesk,
        at: Instant,
    ): List<TimedProcessStep> {
        if (!desk.settlementDue) return emptyList()
        val moved = payments.since(history.first().accommodationId, desk.bookingId, desk.invoiceDueAt!!, desk.reservationId)
        val money = CheckoutMoney(moved.collected, moved.transferred, moved.refunded, moved.firstAt, moved.lastAt)
        return desk.settled(money, null, at, desk.roomAttributes)
    }
}
