package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.einvoice.application.result.EinvoiceOperationException
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationFailureKind

/** Provider implementation failures remain outside the caller's public contract. */
internal fun <T> einvoiceContext(block: () -> T): T =
    try {
        block()
    } catch (failure: EinvoiceOperationException) {
        throw failure
    } catch (failure: RuntimeException) {
        throw EinvoiceOperationException(
            "EINVOICE_UNAVAILABLE",
            EinvoiceOperationFailureKind.UNAVAILABLE,
            "Required context is unavailable",
        )
    }
