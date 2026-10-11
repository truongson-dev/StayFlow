package com.diid.stayflow.task

import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskCategory
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class TaskDeferralTest {
    private val now = Instant.parse("2026-10-10T00:00:00Z")

    private fun task(origin: String = "scheduled_housekeeping") =
        Task.create("task", "hotel", "room", "stay", TaskCategory.parse("house-keeping"), "Clean", null, origin, now)

    @Test fun `early resume compensates only actual pause and is idempotent`() {
        val paused = task().defer(now.plusSeconds(600), now.plusSeconds(30))
        val resumed = paused.resume(now.plusSeconds(120))
        assertEquals(now, resumed.createdAt)
        assertEquals(now.plusSeconds(90), resumed.waitingSlaAnchor)
        assertEquals(90000L, resumed.waitingPauseMillis)
        assertNull(resumed.deferral)
        assertSame(resumed, resumed.resume(now.plusSeconds(180)))
    }

    @Test fun `late worker caps compensation at requested end`() {
        val resumed = task().defer(now.plusSeconds(600), now.plusSeconds(60)).resume(now.plusSeconds(900))
        assertEquals(540000L, resumed.waitingPauseMillis)
    }

    @Test fun `extending a pause retains its start without double counting`() {
        val paused =
            task()
                .defer(now.plusSeconds(600), now.plusSeconds(60))
                .defer(now.plusSeconds(1200), now.plusSeconds(300))
        assertEquals(now.plusSeconds(60), paused.deferral?.startedAt)
        assertEquals(1140000L, paused.resume(now.plusSeconds(1200)).waitingPauseMillis)
    }

    @Test fun `held cleaning retains holder and original acceptance while future deadlines move`() {
        val held = task().claim("staff", now.plusSeconds(10), staffRoles = setOf("housekeeper"))
        val before = requireNotNull(held.processing)
        val resumed = held.defer(now.plusSeconds(600), now.plusSeconds(60)).resume(now.plusSeconds(180))
        assertEquals(held.status, resumed.status)
        assertEquals("staff", resumed.ownerStaffId)
        assertEquals(before.startedAt, resumed.processing?.startedAt)
        assertEquals(before.reminderAt.plusSeconds(120), resumed.processing?.reminderAt)
        assertEquals(before.deadlineAt.plusSeconds(120), resumed.processing?.deadlineAt)
    }

    @Test fun `pause never rewrites an already delivered reminder`() {
        val held = task().claim("staff", now, staffRoles = setOf("housekeeper"))
        val remindedAt = requireNotNull(held.processing).reminderAt
        val reminded = held.processingAlert(remindedAt, false)
        val resumed = reminded.defer(remindedAt.plusSeconds(600), remindedAt).resume(remindedAt.plusSeconds(300))
        assertEquals(remindedAt, resumed.processing?.remindedAt)
        assertEquals(remindedAt, resumed.processing?.reminderAt)
        assertEquals(requireNotNull(reminded.processing).deadlineAt.plusSeconds(300), resumed.processing?.deadlineAt)
    }

    @Test fun `deferral blocks work but permits shift-end handback and checkout withdrawal`() {
        val paused = task().defer(now.plusSeconds(600), now)
        assertThrows(TaskFailure::class.java) { paused.claim("staff", now.plusSeconds(10), staffRoles = setOf("housekeeper")) }
        assertThrows(TaskFailure::class.java) { paused.assign("staff", now.plusSeconds(10)) }
        val held = task().claim("staff", now, staffRoles = setOf("housekeeper")).defer(now.plusSeconds(600), now)
        assertThrows(TaskFailure::class.java) { held.complete("staff", now.plusSeconds(10)) }
        val returned = held.release(now.plusSeconds(60))
        assertNull(returned.ownerStaffId)
        assertEquals(held.deferral, returned.deferral)
        assertNull(returned.retract(now.plusSeconds(120)).deferral)
    }

    @Test fun `ordinary tasks and excessive or backwards pauses are rejected`() {
        assertThrows(TaskFailure::class.java) { task("manual").defer(now.plusSeconds(60), now) }
        assertThrows(TaskFailure::class.java) { task().defer(now.plusSeconds(86401), now) }
        assertThrows(TaskFailure::class.java) { task().defer(now, now) }
        assertThrows(TaskFailure::class.java) { task().defer(now.plusSeconds(60), now).resume(now.minusSeconds(1)) }
    }
}
