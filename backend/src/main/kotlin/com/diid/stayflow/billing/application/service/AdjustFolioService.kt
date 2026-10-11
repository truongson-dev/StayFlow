package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.AdjustFolioCommand
import com.diid.stayflow.billing.application.command.FolioAdjustmentCommand
import com.diid.stayflow.billing.application.port.inbound.AdjustFolioByIdUseCase
import com.diid.stayflow.billing.application.port.inbound.AdjustFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingAdjustmentRequests
import com.diid.stayflow.billing.application.port.outbound.BillingAdjustmentRequestsRecord
import com.diid.stayflow.billing.application.port.outbound.BillingAudit
import com.diid.stayflow.billing.application.port.outbound.BillingAuditEvent
import com.diid.stayflow.billing.application.port.outbound.BillingBookings
import com.diid.stayflow.billing.application.port.outbound.BillingLocks
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.port.outbound.BillingVatRates
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.PaymentIdempotency
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.service.BillingPolicy
import java.util.UUID

class AdjustFolioService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val bookings: BillingBookings,
    private val policy: BillingPolicy,
    private val vatRates: BillingVatRates,
    private val requests: BillingAdjustmentRequests,
    private val locks: BillingLocks,
    private val audit: BillingAudit,
    private val reservations: ReservationFolios,
    private val accounts: FolioAccounts,
    private val chargeScopes: BookingChargeScopes,
    private val closure: FolioClosure,
) : AdjustFolioUseCase,
    AdjustFolioByIdUseCase {
    override fun execute(command: AdjustFolioCommand) =
        adjust(
            command.accommodationId,
            command.bookingId,
            null,
            command.amount,
            command.reason,
            command.idempotencyKey,
            command.reservationId,
        )

    override fun execute(command: FolioAdjustmentCommand) =
        adjust(
            command.accommodationId,
            null,
            command.folioId,
            command.amount,
            command.reason,
            command.idempotencyKey,
            command.reservationId,
        )

    private fun adjust(
        accommodationId: String,
        bookingId: String?,
        folioId: String?,
        amount: Long,
        reason: String?,
        idempotencyKey: String?,
        reservationId: String?,
    ) = billingOperation {
        work.execute {
            val scope = access.require(accommodationId, BillingPermission.FOLIO_ADJUST, write = true)
            val idempotency =
                idempotencyKey?.let {
                    PaymentIdempotency(
                        it,
                        if (folioId != null) {
                            fingerprint(*listOfNotNull<Any>("FOLIO", folioId, amount, reason?.trim(), reservationId).toTypedArray())
                        } else {
                            fingerprint(*listOfNotNull<Any>(bookingId, amount, reason?.trim(), reservationId).toTypedArray())
                        },
                    )
                }
            if (idempotency != null) {
                locks.acquire(scope.id, "billing:adjustment:${idempotency.key}")
                requests.find(scope.id, idempotency.key)?.let { stored ->
                    stored.idempotency.requireSameRequest(idempotency)
                    return@execute ledger.byId(scope.id, stored.folioId, lock = true).result()
                }
            }
            val state =
                if (folioId != null) {
                    ledger.byId(scope.id, folioId, lock = true)
                } else {
                    ledger.load(scope.id, requireNotNull(bookingId), lock = true)
                }
            val folio = state.folio
            // Legacy booking adjustments retain their cancellation policy; native accounts resolve real stay status.
            val account =
                if (folioId != null) {
                    accounts.read(folio)
                } else {
                    bookings.find(scope.id, requireNotNull(bookingId)) ?: missing("Booking not found")
                }
            val priceSources =
                if (bookingId != null) {
                    val ownership = chargeScopes.read(state, bookingId)
                    state.charges.filter { ownership.price(it) || ownership.priceAdjustment(it) }
                } else {
                    state.charges
                }
            policy.adjustable(folio, account, state.charges, amount)
            if (bookingId != null) policy.adjustable(folio, account, priceSources, amount)
            val origin = reservations.originOf(state, reservationId)
            val adjustment =
                FolioCharge
                    .adjustment(
                        UUID.randomUUID().toString(),
                        folio,
                        amount,
                        vatRates.percent(scope.id),
                        reason,
                        scope.author(),
                        scope.now,
                        origin,
                        reservations.kindOn(state, origin),
                    ).let { charge ->
                        if (folioId == null) charge else charge.copy(ref = ChargeRef(ChargeRef.FOLIO_ADJUSTMENT, charge.id))
                    }
            reservations.requireInvoiceChanges(state, state.charges + adjustment)
            folios.insertCharge(adjustment)
            if (idempotency != null) {
                requests.insert(scope.id, BillingAdjustmentRequestsRecord(idempotency, folio.id))
            }
            audit.record(
                BillingAuditEvent(
                    scope.id,
                    "billing.folio.adjusted",
                    scope.actor?.type ?: "SYSTEM",
                    scope.actor?.id,
                    "folio",
                    folio.id,
                    scope.now,
                    before = emptyMap(),
                    after = mapOf("adjustment" to amount),
                    links =
                        mapOf("folio" to folio.id) +
                            listOfNotNull(
                                folio.bookingId?.let { "booking" to it },
                                folio.primaryReservationId?.let { "reservation" to it },
                            ).toMap(),
                    reason = reason,
                ),
            )
            val updated = ledger.state(folio)
            if (!policy.closesAfterSettlement(account, updated.balance) ||
                !closure.canClose(updated, rejectUnsettled = false)
            ) {
                return@execute updated.result()
            }
            val closed = folio.close(updated.balance, scope.now)
            folios.update(closed)
            updated.with(folio = closed).result()
        }
    }
}
