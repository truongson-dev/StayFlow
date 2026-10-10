package com.diid.stayflow.task.domain.model

import com.diid.stayflow.task.domain.exception.conflict
import com.diid.stayflow.task.domain.exception.invalid
import java.time.Duration
import java.time.Instant

/** Captured once when work is first accepted. Handover, release and policy edits never restart this clock. */
data class TaskProcessingClock(
    val startedAt: Instant,
    val reminderAt: Instant,
    val deadlineAt: Instant,
    val remindedAt: Instant? = null,
    val escalatedAt: Instant? = null,
) {
    init {
        if (!reminderAt.isAfter(startedAt) || !deadlineAt.isAfter(reminderAt) ||
            remindedAt?.isBefore(reminderAt) == true || escalatedAt?.isBefore(deadlineAt) == true
        ) {
            invalid("Invalid task processing clock")
        }
    }

    /** Only future alerts move. Already delivered reminders/escalations remain truthful historical timestamps. */
    fun compensatePause(duration: Duration): TaskProcessingClock {
        if (duration.isNegative) invalid("Pause duration must not be negative")
        return copy(
            reminderAt = if (remindedAt == null && escalatedAt == null) reminderAt.plus(duration) else reminderAt,
            deadlineAt = if (escalatedAt == null) deadlineAt.plus(duration) else deadlineAt,
        )
    }

    fun reminderDue(now: Instant) = remindedAt == null && escalatedAt == null && !now.isBefore(reminderAt) && now.isBefore(deadlineAt)

    fun escalationDue(now: Instant) = escalatedAt == null && !now.isBefore(deadlineAt)

    fun remind(now: Instant): TaskProcessingClock {
        if (!reminderDue(now)) conflict("Processing reminder is not due")
        return copy(remindedAt = now)
    }

    fun escalate(now: Instant): TaskProcessingClock {
        if (!escalationDue(now)) conflict("Processing escalation is not due")
        return copy(escalatedAt = now)
    }
}
