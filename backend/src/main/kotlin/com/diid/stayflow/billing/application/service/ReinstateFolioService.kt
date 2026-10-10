package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.ReinstateFolioCommand
import com.diid.stayflow.billing.application.command.ReinstateFolioRoomCommand
import com.diid.stayflow.billing.application.port.inbound.ReinstateFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingAudit
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.result.ReinstatedFolioResult
import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.service.BillingPolicy
import com.diid.stayflow.billing.domain.service.RoomFeeReversal

/**
 * A reinstated no-show (B36): like OPERA Cloud, which removes the no-show posting when a reservation is reinstated, the
 * money the no-show kept leaves the folio; legacy waivers are trimmed only beyond the remaining fees, and a folio the
 * no-show closed opens again so the stay can be charged. What rooms given up before the no-show kept stays. What the
 * closure moved to a debt and nobody has paid returns to the folio as a step of the reinstate, so it asks for no
 * permission of its own. A single reinstated room (B79) takes only its own line off; the folio is open, so nothing
 * reopens, and giving up one room opened no debt.
 */
class ReinstateFolioService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val policy: BillingPolicy,
    private val accounts: ReservationFolios,
    private val chargeScopes: BookingChargeScopes,
    private val desk: PaymentDesk,
    private val audit: BillingAudit,
) : ReinstateFolioUseCase {
    override fun execute(command: ReinstateFolioCommand) =
        billingOperation {
            work.execute {
                val actor = command.actor?.let { BillingActorRef(it.type, it.id) } ?: BillingActorRef.CLOSURE
                val scope = access.system(command.accommodationId, write = true, actor = actor)
                val folio = ledger.require(scope.id, command.bookingId, lock = true)
                val state = ledger.state(folio)
                val reversal =
                    policy.bookingFeeReversal(
                        feeSources(state, command.bookingId),
                        command.bookingId,
                        command.bookingRoomIds,
                        scope.now,
                    )
                reverse(scope.id, state, reversal)
                val open = folio.reopen(scope.now)
                if (open != folio) folios.update(open)
                desk.returnClosedBalance(scope, state).forEach { audit.paymentRefunded(scope, command.bookingId, it) }
                ReinstatedFolioResult(reversal.reversed, ledger.state(open).balanceResult())
            }
        }

    override fun execute(command: ReinstateFolioRoomCommand) =
        billingOperation {
            work.execute {
                val actor = command.actor?.let { BillingActorRef(it.type, it.id) }
                val scope = access.system(command.accommodationId, write = true, actor = actor)
                val state = accounts.target(scope.id, command.bookingId, command.bookingRoomId, MoneyKind.STAY, scope.now)
                val folio = state.folio
                folio.requireOpen()
                val reversal = policy.roomFeeReversal(feeSources(state, command.bookingId), command.bookingRoomId, scope.now)
                reverse(scope.id, state, reversal)
                ReinstatedFolioResult(reversal.reversed, ledger.state(folio).balanceResult())
            }
        }

    private fun feeSources(
        state: FolioState,
        bookingId: String,
    ): List<FolioCharge> {
        val ownership = chargeScopes.read(state, bookingId)
        return state.charges.filter { ownership.fee(it) || ownership.feeWaiver(it) }
    }

    private fun reverse(
        accommodationId: String,
        state: FolioState,
        reversal: RoomFeeReversal,
    ) {
        val trimmed = reversal.trimmed.map { it.id }.toSet()
        accounts.requireInvoiceChanges(
            state,
            state.charges.filter { it.id !in reversal.removed && it.id !in trimmed } + reversal.trimmed,
        )
        folios.deleteChargesById(accommodationId, state.folio.id, reversal.removed)
        reversal.trimmed.forEach(folios::updateCharge)
    }
}
