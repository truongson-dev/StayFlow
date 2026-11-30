package com.diid.stayflow.billing.adapter.inbound.web.mapper

import com.diid.stayflow.billing.adapter.inbound.web.response.BillingActorResponse
import com.diid.stayflow.billing.adapter.inbound.web.response.FolioChargeResponse
import com.diid.stayflow.billing.adapter.inbound.web.response.FolioResponse
import com.diid.stayflow.billing.adapter.inbound.web.response.FolioTransferResponse
import com.diid.stayflow.billing.adapter.inbound.web.response.PaymentRecordResponse
import com.diid.stayflow.billing.adapter.inbound.web.response.PaymentResponse
import com.diid.stayflow.billing.adapter.inbound.web.response.SettledReceivableRefundSourceResponse
import com.diid.stayflow.billing.application.result.BillingActorResult
import com.diid.stayflow.billing.application.result.FolioChargeResult
import com.diid.stayflow.billing.application.result.FolioResult
import com.diid.stayflow.billing.application.result.PaymentRecordResult
import com.diid.stayflow.billing.application.result.PaymentResult

internal fun BillingActorResult.response() = BillingActorResponse(type, id)

internal fun FolioChargeResult.response() =
    FolioChargeResponse(
        id,
        type,
        description,
        quantity,
        unitAmount,
        amount,
        vatPercent,
        vatAmount,
        refType,
        refId,
        createdBy?.response(),
        createdAt,
        updatedAt,
        originReservationId,
    )

internal fun PaymentResult.response() =
    PaymentResponse(
        id,
        folioId,
        kind,
        method,
        amount,
        reference,
        note,
        cashEntryId,
        cashShiftId,
        debtId,
        receivedBy.response(),
        paidAt,
        sourcePaymentId,
        reservationId,
    )

internal fun FolioResult.response() =
    FolioResponse(
        id,
        bookingId,
        status,
        closedAt,
        subtotal,
        vat,
        total,
        paid,
        balance,
        charges.map { it.response() },
        payments.map { it.response() },
        createdAt,
        updatedAt,
        settledReceivableRefundSources.map {
            SettledReceivableRefundSourceResponse(it.sourcePaymentId, it.debtId, it.partyName, it.method, it.settledRefundable)
        },
        transfers.map { FolioTransferResponse(it.id, it.paymentId, it.method, it.fromFolioId, it.toFolioId, it.amount, it.createdAt) },
        pendingCashAmount,
    )

internal fun PaymentRecordResult.response() = PaymentRecordResponse(payment.response(), balance, idempotent)
