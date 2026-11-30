package com.diid.stayflow.task

import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.service.TaskSlaPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class TaskProcessingClockTest {
    private val now = Instant.parse("2026-10-10T00:00:00Z")

    private fun task() = Task.create("task", "hotel", null, null, TaskCategory.parse("house-keeping"), "Clean", "creator", "manual", now)

    @Test fun `first acceptance captures processing SLA independently of creation and later policy changes`() {
        val acceptedAt = now.plusSeconds(120)
        val claimed =
            task().claim(
                "a",
                acceptedAt,
                TaskSlaPolicy(processingReminderMinutes = 15, processingEscalationMinutes = 45),
                staffRoles = setOf("housekeeper"),
            )
        val clock = requireNotNull(claimed.processing)
        assertEquals(acceptedAt, clock.startedAt)
        assertEquals(acceptedAt.plusSeconds(900), clock.reminderAt)
        assertEquals(acceptedAt.plusSeconds(2700), clock.deadlineAt)
        val returned = claimed.release(now.plusSeconds(1200))
        val assigned =
            returned.assign(
                "b",
                now.plusSeconds(1800),
                TaskSlaPolicy(processingReminderMinutes = 60, processingEscalationMinutes = 120),
            )
        assertEquals(clock, assigned.processing)
        assertEquals(clock, assigned.reassign("c", now.plusSeconds(1900)).processing)
    }

    @Test fun `processing reminder and escalation keep work assigned and each fire once`() {
        val claimed = task().claim("a", now, staffRoles = setOf("housekeeper"))
        val clock = requireNotNull(claimed.processing)
        assertFalse(clock.reminderDue(clock.reminderAt.minusNanos(1)))
        val reminded = claimed.processingAlert(clock.reminderAt, false)
        assertEquals(claimed.status, reminded.status)
        assertEquals("a", reminded.ownerStaffId)
        assertFalse(requireNotNull(reminded.processing).reminderDue(clock.reminderAt))
        assertThrows(TaskFailure::class.java) { reminded.processingAlert(clock.reminderAt, false) }
        val escalated = reminded.processingAlert(clock.deadlineAt, true)
        assertEquals(claimed.status, escalated.status)
        assertEquals("a", escalated.ownerStaffId)
        assertFalse(requireNotNull(escalated.processing).escalationDue(clock.deadlineAt.plusSeconds(1)))
    }

    @Test fun `late sweeps escalate without an obsolete reminder and terminal tasks cannot alert`() {
        val claimed = task().assign("a", now.plusSeconds(1200))
        val clock = requireNotNull(claimed.processing)
        assertFalse(clock.reminderDue(clock.deadlineAt))
        assertTrue(clock.escalationDue(clock.deadlineAt))
        val finished = claimed.complete("a", clock.deadlineAt)
        assertThrows(TaskFailure::class.java) { finished.processingAlert(clock.deadlineAt, true) }
        assertThrows(TaskFailure::class.java) { task().processingAlert(now.plusSeconds(6000), true) }
    }
}
