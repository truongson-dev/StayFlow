package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.RecordGuestOrderPaymentCommand
import com.diid.stayflow.billing.application.result.PaymentRecordResult

fun interface RecordGuestOrderPaymentUseCase {
    fun execute(command: RecordGuestOrderPaymentCommand): PaymentRecordResult
}
