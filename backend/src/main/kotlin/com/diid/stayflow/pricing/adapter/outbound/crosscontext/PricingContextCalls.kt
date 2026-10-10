package com.diid.stayflow.pricing.adapter.outbound.crosscontext

import com.diid.stayflow.pricing.domain.exception.PricingFailure
import com.diid.stayflow.pricing.domain.exception.PricingFailureKind

/** Another context failing unexpectedly surfaces as PRICING_UNAVAILABLE, never as its own exception type. */
internal fun <T> pricingContext(block: () -> T): T =
    try {
        block()
    } catch (failure: PricingFailure) {
        throw failure
    } catch (failure: RuntimeException) {
        throw PricingFailure("PRICING_UNAVAILABLE", PricingFailureKind.UNAVAILABLE, "A pricing dependency is unavailable")
    }
