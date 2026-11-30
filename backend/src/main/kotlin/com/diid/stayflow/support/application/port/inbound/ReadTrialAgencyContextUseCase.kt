package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.result.TrialAgencyContextResult

/** Internal resource facts; the consumer authorizes the requesting actor. */
fun interface ReadTrialAgencyContextUseCase {
    fun execute(
        id: String,
        lock: Boolean,
    ): TrialAgencyContextResult?
}
