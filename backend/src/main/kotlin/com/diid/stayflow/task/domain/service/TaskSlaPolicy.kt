package com.diid.stayflow.task.domain.service

import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.model.TaskProcessingClock
import java.time.Duration
import java.time.Instant

/** Waiting SLA follows creation; processing thresholds are captured once, on first acceptance. */
data class TaskSlaPolicy(
    val reminderMinutes: Int = 5,
    val escalationMinutes: Int = 10,
    val reminderEnabled: Boolean = true,
    val processingReminderMinutes: Int = 30,
    val processingEscalationMinutes: Int = 60,
    val includeOffDutyManagers: Boolean = false,
) {
    init {
        if (reminderMinutes <= 0 || escalationMinutes <= reminderMinutes) invalid("Invalid Task SLA durations")
        if (processingReminderMinutes <= 0 ||
            processingEscalationMinutes <= processingReminderMinutes
        ) {
            invalid("Invalid processing SLA durations")
        }
    }

    fun processingClock(startedAt: Instant) =
        TaskProcessingClock(
            startedAt,
            startedAt.plusSeconds(processingReminderMinutes.toLong() * 60),
            startedAt.plusSeconds(processingEscalationMinutes.toLong() * 60),
        )

    private val reminderDelay = Duration.ofMinutes(reminderMinutes.toLong())
    private val escalationDelay = Duration.ofMinutes(escalationMinutes.toLong())

    fun reminderAt(createdAt: Instant): Instant = createdAt.plus(reminderDelay)

    fun escalationAt(createdAt: Instant): Instant = createdAt.plus(escalationDelay)

    fun reminderDue(
        createdAt: Instant,
        now: Instant,
    ) = reminderEnabled && !now.isBefore(reminderAt(createdAt)) && !escalationDue(createdAt, now)

    fun escalationDue(
        createdAt: Instant,
        now: Instant,
    ) = !now.isBefore(escalationAt(createdAt))
}
