package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.SplitBookingFolioCommand
import com.diid.stayflow.billing.application.port.inbound.SplitBookingFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.FolioReservation
import com.diid.stayflow.billing.domain.model.FolioTransfer
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.model.PaymentMode
import com.diid.stayflow.billing.domain.model.exactAmount
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.FolioTransferRepository
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository
import com.diid.stayflow.billing.domain.service.DepositRoom
import com.diid.stayflow.billing.domain.service.DepositSplit
import java.time.Instant
import java.util.UUID

/**
 * Cuts a group's one folio into the chosen shape at its first check-in. Money only moves: the booking's total and paid are
 * the same afterwards or the transaction aborts. External hotels hold no folio, so nothing happens for them.
 */
class SplitBookingFolioService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val members: ReservationFolioRepository,
    private val transfers: FolioTransferRepository,
    private val invoiceProtection: FolioInvoiceProtection,
) : SplitBookingFolioUseCase {
    override fun execute(command: SplitBookingFolioCommand) =
        billingOperation {
            work.execute<Unit> {
                val scope = access.system(command.accommodationId, write = true)
                val mode = command.mode?.let(PaymentMode::parse) ?: PaymentMode.SHARED_ALL
                val booked = ledger.folios(scope.id, command.bookingId, lock = true)
                if (booked.isEmpty() || mode == PaymentMode.SHARED_ALL || command.rooms.size < 2) return@execute
                val state = ledger.state(booked.single())
                state.folio.requireOpen()
                when (mode) {
                    PaymentMode.SEPARATE -> separate(state, command.rooms, scope.now)
                    else -> shareStay(state, command.rooms, scope.now)
                }
                val after = ledger.states(scope.id, command.bookingId).bookingBalance()
                check(
                    after.total == state.balance.total && after.paid == state.balance.paid,
                ) { "A folio split changed the booking's money" }
            }
        }

    /** Every room but the last leaves with its lines and its share of the money; the last keeps the folio and all given-up rooms. */
    private fun separate(
        state: FolioState,
        rooms: List<String>,
        now: Instant,
    ) {
        val leaving = rooms.dropLast(1)
        requireInvoiceFree(state, state.charges.filterNot { it.originReservationId in leaving })
        val given = state.charges.filter { it.originReservationId !in rooms }
        val shares = DepositSplit.plan(state.funds, rooms.map { DepositRoom(it, roomPrice(state, it)) }, gross(given))
        leaving.forEach { room ->
            val folio = open(state, now)
            MoneyKind.entries.forEach { hand(state, folio, room, it) }
            folios.moveCharges(state.folio.accommodationId, chargesOf(state, room) { true }, folio.id)
            shares.filter { it.reservationId == room }.forEach { share ->
                transfers.insert(
                    FolioTransfer(
                        UUID.randomUUID().toString(),
                        state.folio.accommodationId,
                        requireNotNull(state.folio.bookingId),
                        share.paymentId,
                        state.folio.id,
                        folio.id,
                        share.amount,
                        now,
                    ),
                )
            }
        }
    }

    /** The folio keeps every room's stay and all the money; each room gets a folio of its own for what it consumes. */
    private fun shareStay(
        state: FolioState,
        rooms: List<String>,
        now: Instant,
    ) {
        requireInvoiceFree(state, state.charges.filterNot { it.originReservationId in rooms && it.moneyKind == MoneyKind.SERVICE })
        rooms.forEach { room ->
            val folio = open(state, now)
            hand(state, folio, room, MoneyKind.SERVICE)
            folios.moveCharges(state.folio.accommodationId, chargesOf(state, room) { it.moneyKind == MoneyKind.SERVICE }, folio.id)
        }
    }

    private fun requireInvoiceFree(
        state: FolioState,
        kept: List<FolioCharge>,
    ) = invoiceProtection.requireUnchanged(state, kept)

    private fun open(
        state: FolioState,
        now: Instant,
    ) = Folio.open(UUID.randomUUID().toString(), state.folio.accommodationId, state.folio.bookingId, now).also(folios::insert)

    private fun hand(
        state: FolioState,
        folio: Folio,
        room: String,
        kind: MoneyKind,
    ) {
        val accommodationId = state.folio.accommodationId
        if (members.find(accommodationId, room, kind) == null) {
            members.attach(FolioReservation(accommodationId, folio.id, room, kind))
        } else {
            members.move(accommodationId, room, kind, folio.id)
        }
    }

    private fun chargesOf(
        state: FolioState,
        room: String,
        taken: (FolioCharge) -> Boolean,
    ) = state.charges
        .filter { it.originReservationId == room && taken(it) }
        .map { it.id }
        .toSet()

    private fun roomPrice(
        state: FolioState,
        room: String,
    ) = sum(state.charges.filter { it.originReservationId == room && it.type == ChargeType.ROOM }.map { it.amount })

    private fun gross(lines: List<FolioCharge>) = sum(lines.map { it.gross })

    private fun sum(amounts: List<Long>) = exactAmount { amounts.fold(0L, Math::addExact) }
}
