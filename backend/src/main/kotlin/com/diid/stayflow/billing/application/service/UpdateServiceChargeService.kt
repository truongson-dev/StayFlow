package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.UpdateServiceChargeCommand
import com.diid.stayflow.billing.application.port.inbound.UpdateServiceChargeUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.port.outbound.BillingVatRates
import com.diid.stayflow.billing.application.result.PostedChargeResult
import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.exception.invalidField
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.model.ServiceRevenueEntry
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import java.time.Instant
import java.util.UUID

/** A service order keeps one SERVICE line per VAT part: `SERVICE_ORDER` (with VAT) and `SERVICE_ORDER_VAT_EXEMPT`. */
class UpdateServiceChargeService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val vatRates: BillingVatRates,
    private val reservations: ReservationFolios,
) : UpdateServiceChargeUseCase {
    override fun execute(command: UpdateServiceChargeCommand) =
        billingOperation {
            work.execute {
                val scope = access.system(command.accommodationId, write = true)
                val state = holding(scope.id, command.bookingId, command.reservationId, command.orderId, scope.now)
                val folio = state.folio
                folio.requireOpen()
                if (command.quantity < 1 || command.amount % command.quantity != 0L) {
                    invalidField("quantity", "The amount must be whole units of the quantity")
                }
                val refType = if (command.hasVat) ChargeRef.SERVICE_ORDER else ChargeRef.SERVICE_ORDER_VAT_EXEMPT
                val ref = ChargeRef(refType, command.orderId)
                val line = folios.findCharge(scope.id, folio.id, ChargeType.SERVICE, ref)
                if (command.reservationId != null && line != null && line.originReservationId != command.reservationId) {
                    conflict("Charge belongs to another consuming reservation", "BILLING_CHARGE_ORIGIN_CONFLICT")
                }
                val written =
                    line?.reprice(command.amount, command.description, scope.now, command.quantity)?.also(folios::updateCharge)
                        ?: FolioCharge
                            .post(
                                UUID.randomUUID().toString(),
                                folio,
                                ChargeType.SERVICE,
                                command.description,
                                command.quantity,
                                command.amount / command.quantity,
                                when {
                                    !command.hasVat -> null
                                    command.fixedVat != null -> command.fixedVat.percent
                                    else -> vatRates.percent(scope.id)
                                },
                                ref,
                                null,
                                scope.now,
                                originReservationId =
                                    reservations.originOf(
                                        state,
                                        command.reservationId
                                            ?: state.charges
                                                .firstOrNull { it.type == ChargeType.SERVICE && it.ref?.id == command.orderId }
                                                ?.originReservationId,
                                    ),
                            ).also(folios::insertCharge)
                reservations.requireInvoiceChanges(state, state.charges.filter { it.id != written.id } + written)
                ServiceRevenueEntry.change(UUID.randomUUID().toString(), line, written, scope.now)?.let(folios::appendServiceRevenue)
                PostedChargeResult(written.result(), line == null, ledger.state(folio).balanceResult())
            }
        }

    /** The folio of the order's room; an order that names no room is found on the folio already holding its lines. */
    private fun holding(
        accommodationId: String,
        bookingId: String?,
        reservationId: String?,
        orderId: String,
        now: Instant,
    ): FolioState {
        if (reservationId != null || bookingId == null) {
            return reservations.target(accommodationId, bookingId, reservationId, MoneyKind.SERVICE, now)
        }
        val states = ledger.states(accommodationId, bookingId, lock = true)
        return states.firstOrNull { state -> state.charges.any { it.type == ChargeType.SERVICE && it.ref?.id == orderId } }
            ?: states.singleOrNull()
            ?: invalidField("reservationId", "Name the room this charge belongs to")
    }
}
