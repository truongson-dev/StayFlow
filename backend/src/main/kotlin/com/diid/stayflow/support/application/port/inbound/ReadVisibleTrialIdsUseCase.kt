package com.diid.stayflow.support.application.port.inbound

/** Current caller's readable trial-request IDs, without contact details or historical ownership assumptions. */
fun interface ReadVisibleTrialIdsUseCase {
    fun execute(): Set<String>
}
