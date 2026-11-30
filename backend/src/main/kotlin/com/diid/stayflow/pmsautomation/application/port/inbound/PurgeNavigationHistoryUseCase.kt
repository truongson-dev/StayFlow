package com.diid.stayflow.pmsautomation.application.port.inbound

/** Scheduled retention job: deletes old runs with their decisions and transitions, and unused old screens. */
fun interface PurgeNavigationHistoryUseCase {
    /** Returns the number of deleted rows. */
    fun execute(): Int
}
