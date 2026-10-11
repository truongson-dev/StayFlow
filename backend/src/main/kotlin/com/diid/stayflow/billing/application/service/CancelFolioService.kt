package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.CancelFolioCommand
import com.diid.stayflow.billing.application.port.inbound.CancelFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.result.CancelledFolioResult
import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.FolioBalance
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.ProRata
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.service.BillingPolicy
import java.util.UUID

/**
 * Booking cancellation and no-show: the stay is no longer charged, the money paid beyond the lines left is kept, room by
 * room on the price of each, and a settled folio closes. Nothing above what was paid is ever charged.
 */
class CancelFolioService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val policy: BillingPolicy,
    private val accounts: ReservationFolios,
    private val chargeScopes: BookingChargeScopes,
    private val closure: FolioClosure,
) : CancelFolioUseCase {
    override fun execute(command: CancelFolioCommand) =
        billingOperation {
            work.execute {
                val actor = command.actor?.let { BillingActorRef(it.type, it.id) }
                val scope = access.system(command.accommodationId, write = true, actor = actor)
                val folio = ledger.require(scope.id, command.bookingId, lock = true)
                folio.requireOpen()
                val before = ledger.state(folio)
                val ownership = chargeScopes.read(before, command.bookingId)
                val removed = before.charges.filter { ownership.price(it) || ownership.priceAdjustment(it) }
                val retained = before.charges - removed.toSet()
                val kept = if (command.keepPaid) FolioBalance.of(retained, before.funds).overpayment else 0L
                val fees =
                    keptShares(before, command.bookingId, removed, kept).map { (ref, origin, amount) ->
                        FolioCharge.post(
                            UUID.randomUUID().toString(),
                            folio,
                            ChargeType.CANCELLATION_FEE,
                            command.feeDescription,
                            1,
                            amount,
                            null,
                            ref,
                            actor,
                            scope.now,
                            origin,
                        )
                    }
                accounts.requireInvoiceChanges(before, retained + fees)
                folios.deleteChargesById(scope.id, folio.id, removed.map { it.id }.toSet())
                fees.forEach(folios::insertCharge)
                val state = ledger.state(folio)
                if (!policy.closesOnCancellation(state.balance) ||
                    !closure.canClose(state, command.bookingId)
                ) {
                    return@execute CancelledFolioResult(kept, state.balanceResult())
                }
                val closed = folio.close(state.balance, scope.now)
                folios.update(closed)
                CancelledFolioResult(kept, state.with(folio = closed).balanceResult())
            }
        }

    /** One share per priced room; a folio with no priced room keeps the amount on the booking's first room. */
    private fun keptShares(
        before: FolioState,
        bookingId: String,
        removed: List<FolioCharge>,
        kept: Long,
    ): List<Triple<ChargeRef, String, Long>> {
        if (kept <= 0) return emptyList()
        val rooms =
            removed
                .filter { it.type == ChargeType.ROOM && it.amount > 0 }
                .groupBy { it.originReservationId }
                .mapValues { (_, lines) -> lines.fold(0L) { sum, line -> Math.addExact(sum, line.amount) } }
        if (rooms.isEmpty()) {
            return listOf(Triple(ChargeRef(ChargeRef.CANCELLATION, bookingId), accounts.firstRoomOf(before), kept))
        }
        return rooms.keys
            .zip(ProRata.split(kept, rooms.values.toList()))
            .filter { (_, share) -> share > 0 }
            .map { (room, share) -> Triple(ChargeRef(ChargeRef.BOOKING_ROOM, room), room, share) }
    }
}
