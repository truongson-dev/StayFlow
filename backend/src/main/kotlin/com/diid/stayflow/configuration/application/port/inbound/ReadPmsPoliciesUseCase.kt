package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.result.PmsPoliciesResult

/** System read for other contexts: no actor, no permission check; joins the caller's transaction if any. */
fun interface ReadPmsPoliciesUseCase {
    fun execute(accommodationId: String): PmsPoliciesResult
}
