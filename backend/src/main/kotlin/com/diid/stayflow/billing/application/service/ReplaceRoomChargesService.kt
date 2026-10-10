package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.ReplaceRoomChargesCommand
import com.diid.stayflow.billing.application.command.RoomChargeLine
import com.diid.stayflow.billing.application.port.inbound.PreviewRoomChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceRoomChargesUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.port.outbound.BillingVatRates
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.FolioStatus
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository
import java.util.UUID

/** Booking edits reprice the stay: ROOM and DISCOUNT lines are replaced as a set, at today's VAT rate, while the folio is open. */
class ReplaceRoomChargesService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val members: ReservationFolioRepository,
    private val stays: BillingStays,
    private val vatRates: BillingVatRates,
    private val accounts: ReservationFolios,
    private val chargeScopes: BookingChargeScopes,
) : ReplaceRoomChargesUseCase,
    PreviewRoomChargesUseCase {
    override fun execute(command: ReplaceRoomChargesCommand) =
        billingOperation {
            work.execute {
                val scope = access.system(command.accommodationId, write = true)
                val booked = ledger.states(scope.id, command.bookingId, lock = true)
                command.rooms.map { it.bookingRoomId }.forEach { room ->
                    if (members.find(scope.id, room, MoneyKind.STAY) == null &&
                        stays.find(scope.id, room)?.bookingId == command.bookingId
                    ) {
                        accounts.join(scope.id, command.bookingId, room, scope.now)
                    }
                }
                val states = booked.map { ledger.byId(scope.id, it.folio.id) } + newlyJoined(scope.id, command.bookingId, booked)
                if (states.none { it.folio.status == FolioStatus.OPEN }) states.first().folio.requireOpen()
                val ownership = chargeScopes.read(states, command.bookingId)
                val previous = states.flatMap { it.charges }.filter(ownership::price)
                val lines = replacementRoomCharges(command, folioOf(scope.id, states), vatRates.percent(scope.id), scope.now, previous)
                states.forEach { state ->
                    val old = previous.filter { it.folioId == state.folio.id }
                    val next = lines.filter { it.folioId == state.folio.id }
                    if (old.size == next.size && next.all { line -> old.any { same(it, line) } }) return@forEach
                    state.folio.requireOpen()
                    val replaced = old.map { it.id }.toSet()
                    accounts.requireInvoiceChanges(state, state.charges.filter { it.id !in replaced } + next)
                    // Keep stable source IDs so an unchanged line keeps its identity through ordinary edits.
                    next.forEach { line -> if (line.id in replaced) folios.updateCharge(line) else folios.insertCharge(line) }
                    folios.deleteChargesById(scope.id, state.folio.id, replaced - next.map { it.id }.toSet())
                }
                ledger.states(scope.id, command.bookingId).bookingBalance()
            }
        }

    override fun preview(
        command: ReplaceRoomChargesCommand,
        cancellationFees: List<RoomChargeLine>,
    ) = billingOperation {
        work.execute {
            val scope = access.system(command.accommodationId, write = false)
            val states = ledger.states(scope.id, command.bookingId, lock = true)
            if (states.none { it.folio.status == FolioStatus.OPEN }) states.first().folio.requireOpen()
            val ownership = chargeScopes.read(states, command.bookingId)
            val previous = states.flatMap { it.charges }.filter(ownership::price)
            val retained = states.flatMap { it.charges }.filterNot(ownership::price)
            val folioOf = folioOf(scope.id, states)
            val fees =
                cancellationFees
                    .filter { fee ->
                        fee.amount > 0 &&
                            retained.none {
                                it.type == ChargeType.CANCELLATION_FEE && it.ref == ChargeRef(ChargeRef.BOOKING_ROOM, fee.bookingRoomId)
                            }
                    }.map { fee ->
                        FolioCharge.post(
                            UUID.randomUUID().toString(),
                            folioOf(fee.bookingRoomId),
                            ChargeType.CANCELLATION_FEE,
                            fee.description,
                            1,
                            fee.amount,
                            null,
                            ChargeRef(ChargeRef.BOOKING_ROOM, fee.bookingRoomId),
                            null,
                            scope.now,
                            fee.bookingRoomId,
                        )
                    }
            val next = retained + replacementRoomCharges(command, folioOf, vatRates.percent(scope.id), scope.now, previous) + fees
            states.map { state -> state.with(charges = next.filter { it.folioId == state.folio.id }) }.bookingBalance()
        }
    }

    /** The folio that takes a room's stay money; a room with no account yet starts on the booking's first folio. */
    private fun folioOf(
        accommodationId: String,
        states: List<FolioState>,
    ): (String) -> Folio =
        { room ->
            val covering = members.find(accommodationId, room, MoneyKind.STAY)?.folioId
            states.firstOrNull { it.folio.id == covering }?.folio ?: states.first().folio
        }

    /** Folios a room added to a group just opened. */
    private fun newlyJoined(
        accommodationId: String,
        bookingId: String,
        booked: List<FolioState>,
    ): List<FolioState> =
        ledger.folios(accommodationId, bookingId).filter { folio -> booked.none { it.folio.id == folio.id } }.map(ledger::state)

    private fun same(
        before: FolioCharge,
        after: FolioCharge,
    ) = before.copy(updatedAt = after.updatedAt) == after
}
