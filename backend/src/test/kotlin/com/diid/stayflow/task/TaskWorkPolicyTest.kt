package com.diid.stayflow.task

import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.service.TaskSlaPolicy
import com.diid.stayflow.task.domain.service.TaskWorkPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class TaskWorkPolicyTest {
    private val now = Instant.parse("2026-10-30T04:00:00Z")
    private val sla = TaskSlaPolicy()

    private fun task(origin: String) = Task.create("task", "hotel", "room", null, TaskCategory.HOUSE_KEEPING, "Work", null, origin, now)

    @Test fun `only checkout inspection adds reception to the ordered work roles`() {
        assertEquals(listOf("housekeeper", "receptionist"), TaskWorkPolicy.roles(task("checkout_inspection")))
        for (origin in listOf("manual", "checkout_finalized", "room_status_changed", "housekeeping_rework")) {
            assertEquals(listOf("housekeeper"), TaskWorkPolicy.roles(task(origin)))
        }
    }

    @Test fun `reception may take an unclaimed inspection after escalation without changing housekeeping claim deadlines`() {
        val pending = task("checkout_inspection").escalateUnstaffed(now)
        assertTrue(TaskWorkPolicy.canClaim(pending, setOf("receptionist"), now, sla))
        assertFalse(TaskWorkPolicy.canClaim(pending, setOf("housekeeper"), now, sla))
        val held = pending.claim("desk", now, sla, setOf("receptionist"))
        assertFalse(TaskWorkPolicy.canClaim(held, setOf("receptionist"), now, sla))
        assertFalse(TaskWorkPolicy.canClaim(held.complete("desk", now), setOf("receptionist"), now, sla))
        val old = task("checkout_inspection")
        assertTrue(TaskWorkPolicy.canClaim(old, setOf("receptionist"), now.plusSeconds(700), sla))
        assertFalse(TaskWorkPolicy.canClaim(old, setOf("housekeeper"), now.plusSeconds(700), sla))
        assertFalse(TaskWorkPolicy.canClaim(task("manual"), setOf("receptionist"), now.plusSeconds(700), sla))
    }
}
