package com.diid.stayflow.task

import com.diid.stayflow.task.adapter.outbound.persistence.domain
import com.diid.stayflow.task.adapter.outbound.persistence.entity
import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskStatus
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotSame
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.lang.reflect.Modifier
import java.time.Instant

class TaskEncapsulationTest {
    private val now = Instant.parse("2026-09-07T00:00:00Z")

    private fun task() = Task.create("task", "hotel", "room", "stay", TaskCategory.HOUSE_KEEPING, "Clean", null, "manual", now)

    @Test fun `new tasks always broadcast without owner or SLA history and expose no copy`() {
        val type = Task::class.java
        assertTrue(type.declaredConstructors.filterNot { it.isSynthetic }.all { Modifier.isPrivate(it.modifiers) })
        assertFalse(type.methods.any { it.name == "copy" || it.name.startsWith("set") })
        assertTrue(type.declaredFields.filterNot { Modifier.isStatic(it.modifiers) }.all { Modifier.isFinal(it.modifiers) })
        val task = task()
        assertEquals(TaskStatus.BROADCASTED, task.status)
        assertNull(task.ownerStaffId)
        assertNull(task.remindedAt)
        assertNull(task.escalatedAt)
        assertThrows(TaskFailure::class.java) { task.complete("staff", now) }
        assertThrows(TaskFailure::class.java) { task.claim("", now, staffRoles = setOf("housekeeper")) }
    }

    @Test fun `complete and cancelled histories retain owner SLA markers and value equality`() {
        val escalated = task().remind(now.plusSeconds(300)).escalate(now.plusSeconds(600))
        val completed = escalated.assign("staff", now.plusSeconds(601)).complete("staff", now.plusSeconds(602))
        for (history in listOf(
            completed,
            escalated.cancel(now.plusSeconds(601)),
            task().claim("staff", now, staffRoles = setOf("housekeeper")),
        )) {
            val restored = history.entity().domain()
            assertNotSame(history, restored)
            assertEquals(history, restored)
            assertEquals(history.hashCode(), restored.hashCode())
            assertEquals(history.ownerStaffId, restored.ownerStaffId)
            assertEquals(history.remindedAt, restored.remindedAt)
            assertEquals(history.escalatedAt, restored.escalatedAt)
            assertThrows(TaskFailure::class.java) { restored.claim("other", now.plusSeconds(603), staffRoles = setOf("housekeeper")) }
        }
        assertThrows(TaskFailure::class.java) { completed.complete("staff", now.plusSeconds(603)) }
    }

    @Test fun `restoration validates owner structure but does not rerun current SLA timing`() {
        val history =
            Task.rehydrate(
                "legacy",
                "hotel",
                "room",
                "stay",
                TaskCategory.HOUSE_KEEPING,
                "Clean",
                TaskStatus.COMPLETED,
                null,
                "manual",
                "staff",
                now,
                now.plusSeconds(60),
                now.plusSeconds(10),
                now.plusSeconds(20),
            )
        assertEquals(history, history.entity().domain())
        assertThrows(TaskFailure::class.java) {
            Task.rehydrate(
                "invalid",
                "hotel",
                "room",
                null,
                TaskCategory.OTHER,
                "Help",
                TaskStatus.COMPLETED,
                "staff",
                "manual",
                null,
                now,
                now,
                null,
                null,
            )
        }
    }
}
