package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.ReplaceCheckoutChargesCommand
import com.diid.stayflow.billing.application.port.inbound.ReplaceCheckoutChargesUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.port.outbound.BillingVatRates
import com.diid.stayflow.billing.domain.exception.invalidField
import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.ExtraVat
import com.diid.stayflow.billing.domain.model.FolioBalance
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.FolioStatus
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import java.util.UUID

/**
 * Booking checkout charges, re-recordable until the key is returned: the booking's `CHECKOUT_EXTRA` EXTRA lines, each
 * with its own VAT (CO-02), and `LATE_CHECK_OUT` SURCHARGE lines (one per booking room, ref id = booking room id, as the
 * early check-in surcharge) are replaced as a set; every other line stays. A cancelled checkout (B73, `keepExtras`)
 * removes the surcharges and leaves the EXTRA lines as ordinary lines: like OPERA postings, what the guest consumed stays
 * on the folio, and the next checkout's set no longer replaces it. A surcharge quoted again at the key (CO-08,
 * `lateOnly`) replaces the surcharges and leaves the EXTRA lines untouched.
 */
class ReplaceCheckoutChargesService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val vatRates: BillingVatRates,
    private val accounts: ReservationFolios,
    private val chargeScopes: BookingChargeScopes,
) : ReplaceCheckoutChargesUseCase {
    override fun execute(command: ReplaceCheckoutChargesCommand) =
        billingOperation {
            work.execute {
                if (command.lateSurcharges.any { it.amount < 0 }) invalidField("lateSurcharges", "Late surcharge must not be negative")
                if (command.lateSurcharges
                        .map { it.bookingRoomId }
                        .distinct()
                        .size != command.lateSurcharges.size
                ) {
                    invalidField("lateSurcharges", "One late surcharge per booking room")
                }
                if ((command.keepExtras || command.lateOnly) && command.extras.isNotEmpty()) {
                    invalidField("extras", "Kept extras take no new lines")
                }
                val actor = command.actor?.let { BillingActorRef(it.type, it.id) }
                val scope = access.system(command.accommodationId, write = true, actor = actor)
                val booked = ledger.states(scope.id, command.bookingId, lock = true)
                if (booked.none { it.folio.status == FolioStatus.OPEN }) booked.first().folio.requireOpen()
                val named = command.extras.mapNotNull { it.bookingRoomId }.toSet()
                val ownership =
                    chargeScopes.read(
                        booked,
                        command.bookingId,
                        command.lateSurcharges.map { it.bookingRoomId }.toSet() + named,
                    )
                if (command.lateSurcharges.any { !ownership.acceptsReservation(it.bookingRoomId) }) {
                    invalidField("lateSurcharges", "Reservation does not belong to this Booking")
                }
                if (named.any { !ownership.acceptsReservation(it) }) invalidField("extras", "Reservation does not belong to this Booking")
                val before = booked.flatMap { it.charges }
                val ownedExtras = before.filter(ownership::checkoutExtra).map { it.id }.toSet()
                val vat = vatRates.percent(scope.id)
                val extras =
                    command.extras.mapIndexed { index, line ->
                        val lineVat = ExtraVat.parse(line.vat, "extras[$index].vat").percent(vat)
                        val account = accounts.target(scope.id, command.bookingId, line.bookingRoomId, MoneyKind.SERVICE, scope.now)
                        FolioCharge.post(
                            UUID.randomUUID().toString(),
                            account.folio,
                            ChargeType.EXTRA,
                            line.description,
                            line.quantity,
                            line.unitAmount,
                            lineVat,
                            ChargeRef(ChargeRef.CHECKOUT_EXTRA, "${command.bookingId}:${index + 1}"),
                            actor,
                            scope.now,
                            accounts.originOf(account, line.bookingRoomId),
                        )
                    }
                val late =
                    command.lateSurcharges.filter { it.amount > 0 }.map { line ->
                        FolioCharge.post(
                            UUID.randomUUID().toString(),
                            accounts.target(scope.id, command.bookingId, line.bookingRoomId, MoneyKind.STAY, scope.now).folio,
                            ChargeType.SURCHARGE,
                            command.lateSurchargeDescription,
                            1,
                            line.amount,
                            vat,
                            ChargeRef(ChargeRef.LATE_CHECK_OUT, line.bookingRoomId),
                            actor,
                            scope.now,
                            line.bookingRoomId,
                        )
                    }
                val stored = (extras + late).associateWith { line -> before.singleOrNull { it.type == line.type && it.ref == line.ref } }
                val replacements =
                    stored.map { (line, old) ->
                        if (old?.originReservationId == line.originReservationId) {
                            line.copy(id = old.id, createdAt = old.createdAt, createdBy = old.createdBy)
                        } else {
                            line
                        }
                    }
                // A line's room never changes: one given to another room is written anew and the old line leaves below.
                val moved =
                    stored
                        .mapNotNull { (line, old) ->
                            old?.takeIf { it.originReservationId != line.originReservationId }?.id
                        }.toSet()
                val extrasRemoved = if (command.lateOnly || command.keepExtras) emptySet() else ownedExtras
                val lateRemoved = before.filter(ownership::lateSurcharge).map { it.id }.toSet()
                val removed = extrasRemoved + lateRemoved
                val replacedIds = replacements.map { it.id }.toSet()
                val kept = if (command.keepExtras) ownedExtras else emptySet()
                booked.forEach { state ->
                    val own = state.charges.map { it.id }.toSet()
                    val added = replacements.filter { it.folioId == state.folio.id }
                    if (added.isEmpty() && own.intersect(removed + moved + kept).isEmpty()) return@forEach
                    state.folio.requireOpen()
                    val next = state.charges.filter { it.id !in removed } + added
                    FolioBalance.requireSupportedAmounts(next, state.funds)
                    accounts.requireInvoiceChanges(state, next)
                    folios.detachChargesById(scope.id, state.folio.id, own.intersect(kept))
                    folios.detachChargesById(scope.id, state.folio.id, own.intersect(moved))
                    added.forEach { line -> if (line.id in own) folios.updateCharge(line) else folios.insertCharge(line) }
                    folios.deleteChargesById(scope.id, state.folio.id, own.intersect(removed) - replacedIds)
                }
                ledger.states(scope.id, command.bookingId).bookingBalance()
            }
        }
}
