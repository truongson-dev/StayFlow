package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.result.BillingActorResult
import com.diid.stayflow.billing.application.result.FolioBalanceResult
import com.diid.stayflow.billing.application.result.FolioChargeResult
import com.diid.stayflow.billing.application.result.FolioResult
import com.diid.stayflow.billing.application.result.FolioTransferResult
import com.diid.stayflow.billing.application.result.PaymentResult
import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.MovedMoney
import com.diid.stayflow.billing.domain.model.Payment

internal fun BillingActorRef.result() = BillingActorResult(type, id)

internal fun FolioCharge.result() =
    FolioChargeResult(
        id,
        type.name,
        description,
        quantity,
        unitAmount,
        amount,
        vatPercent,
        vatAmount,
        ref?.type,
        ref?.id,
        createdBy?.result(),
        createdAt,
        updatedAt,
        originReservationId,
    )

internal fun Payment.result() =
    PaymentResult(
        id,
        folioId,
        kind.name,
        method.name,
        amount,
        reference,
        note,
        cashEntryId,
        cashShiftId,
        debtId,
        receivedBy.result(),
        paidAt,
        sourcePaymentId,
        reservationId,
    )

internal fun MovedMoney.result() =
    FolioTransferResult(
        transfer.id,
        transfer.paymentId,
        payment.method.name,
        transfer.fromFolioId,
        transfer.toFolioId,
        transfer.amount,
        transfer.createdAt,
    )

internal fun FolioState.result() =
    FolioResult(
        folio.id,
        folio.bookingId,
        folio.status.name,
        folio.closedAt,
        balance.total - vat,
        vat,
        balance.total,
        balance.paid,
        balance.balance,
        charges.map { it.result() },
        payments.map { it.result() },
        folio.createdAt,
        folio.updatedAt,
        transfers = moved.map { it.result() },
    )

internal fun FolioState.balanceResult() =
    FolioBalanceResult(
        folio.id,
        folio.bookingId,
        folio.status.name,
        balance.total - vat,
        vat,
        balance.total,
        balance.paid,
        balance.balance,
    )
