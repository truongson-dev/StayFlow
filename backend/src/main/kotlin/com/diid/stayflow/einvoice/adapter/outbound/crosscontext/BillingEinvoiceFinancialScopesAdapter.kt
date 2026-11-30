package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.port.inbound.ReadFolioFinancialScopeUseCase
import com.diid.stayflow.billing.application.query.FolioFinancialScopeQuery
import com.diid.stayflow.billing.application.query.FolioFinancialScopesQuery
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.billing.application.result.BillingOperationFailureKind
import com.diid.stayflow.billing.application.result.FolioFinancialScopeResult
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFinancialScope
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFinancialScopes
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFolio
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFolioMissing
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationException
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationFailureKind
import com.diid.stayflow.einvoice.domain.service.FolioCharge
import com.diid.stayflow.einvoice.domain.service.LineVat

class BillingEinvoiceFinancialScopesAdapter(
    private val scopes: ReadFolioFinancialScopeUseCase,
) : EinvoiceFinancialScopes {
    override fun read(
        accommodationId: String,
        folioId: String,
    ) = read { scopes.execute(FolioFinancialScopeQuery(accommodationId, folioId = folioId)).scope() }

    override fun forReservation(
        accommodationId: String,
        reservationId: String,
    ) = read { scopes.covering(FolioFinancialScopesQuery(accommodationId, reservationId = reservationId)).map { it.scope() } }

    override fun forBooking(
        accommodationId: String,
        bookingId: String,
    ) = read { scopes.execute(FolioFinancialScopeQuery(accommodationId, bookingId = bookingId)).scope() }

    override fun ofBooking(
        accommodationId: String,
        bookingId: String,
    ) = read { scopes.covering(FolioFinancialScopesQuery(accommodationId, bookingId = bookingId)).map { it.scope() } }

    private fun <T> read(call: () -> T): T =
        try {
            call()
        } catch (failure: BillingOperationException) {
            if (failure.kind == BillingOperationFailureKind.NOT_FOUND) throw EinvoiceFolioMissing()
            throw EinvoiceOperationException(
                "EINVOICE_FINANCIAL_SCOPE_INVALID",
                EinvoiceOperationFailureKind.valueOf(failure.kind.name),
                "Financial scope is unavailable",
                failure.params,
            )
        }

    private fun FolioFinancialScopeResult.scope() =
        EinvoiceFinancialScope(
            folioId,
            bookingId,
            EinvoiceFolio(
                total,
                charges.map {
                    FolioCharge(it.id, it.type, it.description, it.amount, LineVat(it.vatPercent, it.vatAmount), it.refType, it.refId)
                },
                transferDebtIds,
            ),
            checkoutComplete,
        )
}
