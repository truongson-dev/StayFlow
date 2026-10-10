package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.result.EinvoiceOperationException
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationFailureKind
import com.diid.stayflow.einvoice.domain.exception.EinvoiceFailure

/** Domain failures leave the context only as its public [EinvoiceOperationException]. */
internal fun <T> einvoiceOperation(block: () -> T): T =
    try {
        block()
    } catch (failure: EinvoiceFailure) {
        throw EinvoiceOperationException(
            failure.code,
            EinvoiceOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
            failure.retryAfterSeconds,
        )
    }
