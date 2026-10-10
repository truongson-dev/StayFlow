package com.diid.stayflow.subscription.application.port.inbound

import com.diid.stayflow.subscription.application.result.PropertyEntitlementsResult

/** Internal entitlement facts, not a substitute for actor/tenant authorization. */
fun interface ReadPropertyEntitlementsUseCase {
    fun execute(accommodationId: String): PropertyEntitlementsResult
}
