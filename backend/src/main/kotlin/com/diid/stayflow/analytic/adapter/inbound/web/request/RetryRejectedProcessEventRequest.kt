package com.diid.stayflow.analytic.adapter.inbound.web.request

import java.time.Instant

data class RetryRejectedProcessEventRequest(
    val expectedFailedAt: Instant,
    val reason: String,
)
