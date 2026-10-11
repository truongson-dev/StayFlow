package com.diid.stayflow.analytic.domain.port.outbound

import com.diid.stayflow.analytic.domain.model.ProcessEventRetry
import java.time.Instant

interface ProcessEventRetryRepository {
    fun exists(
        eventId: String,
        failedAt: Instant,
    ): Boolean

    fun append(retry: ProcessEventRetry)
}
