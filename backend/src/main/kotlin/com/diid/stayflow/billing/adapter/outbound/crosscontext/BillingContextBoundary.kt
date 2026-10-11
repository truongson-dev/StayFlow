package com.diid.stayflow.billing.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.billing.application.result.BillingOperationFailureKind

/** Provider implementation failures remain outside the caller's public contract. */
internal fun <T> billingContext(block: () -> T): T =
    try {
        block()
    } catch (failure: BillingOperationException) {
        throw failure
    } catch (failure: RuntimeException) {
        throw BillingOperationException("BILLING_UNAVAILABLE", BillingOperationFailureKind.UNAVAILABLE, "Required context is unavailable")
    }
