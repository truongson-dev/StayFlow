package com.diid.stayflow.analytic.application.port.outbound

fun interface AnalyticProcessThresholds {
    fun read(
        accommodationId: String,
        processId: String,
        processVersion: Int,
    ): Map<String, Long>

    /** Existing task processing reminder, only for steps carrying an explicit task reference. */
    fun taskProcessingDefault(accommodationId: String): Long? = null
}
