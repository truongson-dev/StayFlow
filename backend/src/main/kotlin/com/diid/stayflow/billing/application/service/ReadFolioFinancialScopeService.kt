package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.inbound.ReadFolioFinancialScopeUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.query.FolioFinancialScopeQuery
import com.diid.stayflow.billing.application.query.FolioFinancialScopesQuery
import com.diid.stayflow.billing.application.result.FolioFinancialScopeResult
import com.diid.stayflow.billing.domain.exception.invalidField
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.FolioStatus
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentMethod
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository

class ReadFolioFinancialScopeService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val accounts: ReservationFolios,
    private val members: ReservationFolioRepository,
    private val stays: BillingStays,
    private val protection: FolioInvoiceProtection,
) : ReadFolioFinancialScopeUseCase {
    override fun execute(query: FolioFinancialScopeQuery) =
        billingOperation {
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                if (listOfNotNull(query.folioId, query.bookingId).size !=
                    1
                ) {
                    invalidField("folioId", "Exactly one account selector is required")
                }
                val folio =
                    query.folioId?.let { ledger.byId(scope.id, it).folio } ?: ledger.require(scope.id, requireNotNull(query.bookingId))
                read(scope.id, folio.id)
            }
        }

    override fun covering(query: FolioFinancialScopesQuery) =
        billingOperation {
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                if (listOfNotNull(query.reservationId, query.bookingId).size !=
                    1
                ) {
                    invalidField("folioId", "Exactly one account selector is required")
                }
                val covering =
                    query.reservationId?.let { room -> accounts.states(scope.id, room).map { it.folio } }
                        ?: ledger.folios(scope.id, requireNotNull(query.bookingId)).ifEmpty { missing("Folio not found") }
                covering.map { read(scope.id, it.id) }
            }
        }

    private fun read(
        accommodationId: String,
        folioId: String,
    ): FolioFinancialScopeResult {
        protection.lock(accommodationId, folioId)
        val state = ledger.byId(accommodationId, folioId)
        val rooms = members.members(accommodationId, state.folio.id).map { it.reservationId }.distinct()
        return FolioFinancialScopeResult(
            state.folio.id,
            state.folio.bookingId,
            state.balance.total,
            state.balance.paid,
            state.charges
                .filter { it.amount != 0L || it.vatAmount != 0L }
                .map { it.result().copy(quantity = 1, unitAmount = it.amount, amount = it.amount, vatAmount = it.vatAmount) },
            state.funds
                .filter { it.kind == PaymentKind.PAYMENT && it.method == PaymentMethod.DIRECT_BILL }
                .mapNotNull { it.debtId }
                .toSet(),
            state.folio.status == FolioStatus.CLOSED && state.balance.balance == 0L && rooms.isNotEmpty() &&
                rooms.all { stays.find(accommodationId, it)?.status !in setOf(null, "PENDING", "IN_HOUSE") },
        )
    }
}
