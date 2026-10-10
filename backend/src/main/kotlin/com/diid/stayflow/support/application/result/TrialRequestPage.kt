package com.diid.stayflow.support.application.result

/** Trial-specific counts leave the other Support pagination contracts unchanged. */
data class TrialRequestPage(
    val items: List<TrialRequestResult>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
    val total: Long,
    val statusCounts: Map<String, Long>,
)
