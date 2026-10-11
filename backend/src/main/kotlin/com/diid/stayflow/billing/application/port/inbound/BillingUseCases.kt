package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.AdjustFolioCommand
import com.diid.stayflow.billing.application.command.RecordPaymentCommand
import com.diid.stayflow.billing.application.command.RefundPaymentCommand
import com.diid.stayflow.billing.application.command.TransferToReceivableCommand
import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.billing.application.result.FolioResult
import com.diid.stayflow.billing.application.result.PaymentRecordResult

// Actor-facing use cases: each resolves the current identity and authorizes it for the accommodation.

fun interface ReadFolioUseCase {
    fun execute(query: FolioQuery): FolioResult
}

fun interface AdjustFolioUseCase {
    fun execute(command: AdjustFolioCommand): FolioResult
}

fun interface RecordPaymentUseCase {
    fun execute(command: RecordPaymentCommand): PaymentRecordResult
}

fun interface RefundPaymentUseCase {
    fun execute(command: RefundPaymentCommand): PaymentRecordResult
}

fun interface TransferToReceivableUseCase {
    fun execute(command: TransferToReceivableCommand): PaymentRecordResult
}
