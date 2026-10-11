package com.diid.stayflow.task.domain.model

import com.diid.stayflow.task.domain.exception.invalid
import java.time.Duration
import java.time.Instant

/** A pause of the existing work, not another visit or a completed cleaning. */
data class TaskDeferral(
    val startedAt: Instant,
    val until: Instant,
) {
    init {
        if (!until.isAfter(startedAt)) invalid("Deferral must end after it starts")
    }

    fun elapsed(now: Instant): Duration {
        if (now.isBefore(startedAt)) invalid("Cannot resume before deferral began")
        return Duration.between(startedAt, minOf(now, until))
    }
}
