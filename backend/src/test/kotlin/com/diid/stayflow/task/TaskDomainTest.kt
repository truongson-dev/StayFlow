package com.diid.stayflow.task

import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskAttachment
import com.diid.stayflow.task.domain.model.TaskCaseKind
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskProcessLink
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.service.TaskSlaPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class TaskDomainTest {
    private val now = Instant.parse("2026-09-07T00:00:00Z")

    private fun task() =
        Task.create("request", "hotel", "room", "reservation", TaskCategory.HOUSE_KEEPING, "Please clean", null, "manual", now)

    @Test fun `a checkout inspection cancelled by reception cannot be completed by the housekeeper`() {
        val inspection =
            Task.create(
                "inspection",
                "hotel",
                "room",
                "reservation",
                TaskCategory.HOUSE_KEEPING,
                "Inspect room",
                null,
                "checkout_inspection",
                now,
            )
        val claimed = inspection.claim("housekeeper", now, staffRoles = setOf("housekeeper"))
        assertEquals(TaskStatus.COMPLETED, claimed.complete("housekeeper", now).status)
        for (cancelled in listOf(inspection.retract(now.plusSeconds(60)), claimed.retract(now.plusSeconds(60)))) {
            assertEquals(TaskStatus.CANCELLED_BY_RECEPTION, cancelled.status)
            assertThrows(TaskFailure::class.java) { cancelled.complete("housekeeper", now.plusSeconds(120)) }
        }
    }

    @Test fun `claim closes exactly at ten minute deadline even before scheduler`() {
        assertEquals("staff", task().claim("staff", now.plusSeconds(599), staffRoles = setOf("housekeeper")).ownerStaffId)
        assertThrows(TaskFailure::class.java) { task().claim("staff", now.plusSeconds(600), staffRoles = setOf("housekeeper")) }
        assertEquals(TaskStatus.FORCE_ASSIGNED, task().assign("staff", now.plusSeconds(600)).status)
    }

    @Test fun `a dispatcher assigns an open task nobody holds at any time, never a held or finished one`() {
        val sla = TaskSlaPolicy()
        val early = task().assign("staff", now.plusSeconds(1))
        assertEquals(listOf(TaskStatus.FORCE_ASSIGNED, "staff"), listOf(early.status, early.ownerStaffId))
        assertTrue(task().dispatchedEarly(sla, now.plusSeconds(599)))
        assertFalse(task().dispatchedEarly(sla, now.plusSeconds(600)))
        assertFalse(task().escalate(now.plusSeconds(600)).dispatchedEarly(sla, now.plusSeconds(600)))
        for (closed in listOf(
            task().claim("staff", now, staffRoles = setOf("housekeeper")),
            task().claim("staff", now, staffRoles = setOf("housekeeper")).complete("staff", now),
            task().cancel(now),
        )) {
            assertThrows(TaskFailure::class.java) { closed.assign("other", now.plusSeconds(1)) }
        }
    }

    @Test fun `reminder and escalation are exclusive and cannot repeat`() {
        val reminder = task().remind(now.plusSeconds(300))
        assertThrows(TaskFailure::class.java) { reminder.remind(now.plusSeconds(301)) }
        assertThrows(TaskFailure::class.java) { task().remind(now.plusSeconds(600)) }
        assertEquals(TaskStatus.ESCALATED_TO_RECEPTION, reminder.escalate(now.plusSeconds(600)).status)
    }

    @Test fun `a task with nobody to offer it to waits for reception from its creation`() {
        val unstaffed = task().escalateUnstaffed(now)
        assertEquals(TaskStatus.ESCALATED_TO_RECEPTION, unstaffed.status)
        assertEquals(listOf(now, now), listOf(unstaffed.escalatedAt, unstaffed.updatedAt))
        assertNull(unstaffed.ownerStaffId)
        assertEquals(TaskStatus.FORCE_ASSIGNED, unstaffed.assign("staff", now.plusSeconds(1)).status)
        assertTrue(unstaffed.cancel(now.plusSeconds(1)).terminal)
        for (taken in listOf(
            unstaffed,
            task().claim("staff", now, staffRoles = setOf("housekeeper")),
            task().escalate(now.plusSeconds(600)),
            task().cancel(now),
        )) {
            assertThrows(TaskFailure::class.java) { taken.escalateUnstaffed(now) }
        }
    }

    @Test fun `cancel remains possible after escalation until someone is assigned`() {
        assertTrue(task().escalate(now.plusSeconds(600)).cancel(now.plusSeconds(601)).terminal)
        assertThrows(TaskFailure::class.java) {
            task().claim("staff", now.plusSeconds(1), staffRoles = setOf("housekeeper")).cancel(now.plusSeconds(2))
        }
    }

    @Test fun `only current owner can complete and needs no evidence or note`() {
        val claimed = task().claim("staff", now, staffRoles = setOf("housekeeper"))
        assertThrows(TaskFailure::class.java) { claimed.complete("other", now) }
        assertEquals(TaskStatus.COMPLETED, claimed.complete("staff", now).status)
        assertThrows(TaskFailure::class.java) { claimed.complete("staff", now).complete("staff", now) }
    }

    @Test fun `attachment requires exactly one uploader and positive bytes`() {
        assertThrows(TaskFailure::class.java) { TaskAttachment("a", "h", "t", "s", "r", "evidence", null, "image/png", 1, "key", now) }
        assertThrows(TaskFailure::class.java) { TaskAttachment("a", "h", "t", "s", null, "evidence", null, "image/png", 0, "key", now) }
    }

    @Test fun `category routing uses agreed role vocabulary`() {
        assertEquals("housekeeper", TaskCategory.parse("supplies").requiredRole)
        assertThrows(TaskFailure::class.java) { TaskCategory.parse("invented") }
        assertFalse(Task.create("staff-task", "hotel", "room", null, TaskCategory.OTHER, "Help", "staff", "manual", now).guestCreated)
    }

    @Test fun `guest requests carry their process case and staff tasks never do`() {
        val link = TaskProcessLink(TaskCaseKind.GUEST_REQUEST, "case")
        assertEquals(link, TaskProcessLink.forCreation(true, "case"))
        assertNull(TaskProcessLink.forCreation(false, null))
        assertThrows(TaskFailure::class.java) { TaskProcessLink.forCreation(true, null) }
        assertThrows(TaskFailure::class.java) { TaskProcessLink.forCreation(false, "case") }
        assertThrows(TaskFailure::class.java) { TaskProcessLink(TaskCaseKind.GUEST_REQUEST, " ") }
        val linked = Task.create("request", "hotel", "room", "reservation", TaskCategory.SUPPLIES, "Towels", null, "manual", now, link)
        assertEquals(link, linked.claim("staff", now, staffRoles = setOf("housekeeper")).processLink)
        assertThrows(TaskFailure::class.java) {
            Task.create("staff-task", "hotel", "room", null, TaskCategory.OTHER, "Help", "staff", "manual", now, link)
        }
    }

    @Test fun `reception withdraws an open guest request even while a housekeeper holds it`() {
        val withdrawn = task().withdraw(now.plusSeconds(1))
        assertEquals(TaskStatus.CANCELLED_BY_RECEPTION, withdrawn.status)
        assertTrue(withdrawn.terminal)
        assertNull(withdrawn.ownerStaffId)
        val held = task().claim("staff", now, staffRoles = setOf("housekeeper")).withdraw(now.plusSeconds(1))
        assertEquals(listOf(TaskStatus.CANCELLED_BY_RECEPTION, "staff"), listOf(held.status, held.ownerStaffId))
        assertThrows(TaskFailure::class.java) { held.withdraw(now.plusSeconds(2)) }
        assertThrows(TaskFailure::class.java) { held.complete("staff", now.plusSeconds(2)) }
        assertThrows(TaskFailure::class.java) {
            task().claim("staff", now, staffRoles = setOf("housekeeper")).complete("staff", now).withdraw(now)
        }
        val internal = Task.create("internal", "hotel", "room", null, TaskCategory.HOUSE_KEEPING, "Restock", "manager", "manual", now)
        assertThrows(TaskFailure::class.java) { internal.withdraw(now) }
    }

    @Test fun `every category routes to housekeepers`() {
        assertEquals(setOf("housekeeper"), TaskCategory.entries.map { it.requiredRole }.toSet())
    }

    @Test fun `a released task rejoins the pool while self-claim is open and keeps its creation SLA`() {
        val reminded = task().remind(now.plusSeconds(300))
        val released = reminded.claim("staff", now.plusSeconds(301), staffRoles = setOf("housekeeper")).release(now.plusSeconds(400))
        assertEquals(listOf(TaskStatus.BROADCASTED, null), listOf(released.status, released.ownerStaffId))
        assertEquals(listOf(now, now.plusSeconds(300), null), listOf(released.createdAt, released.remindedAt, released.escalatedAt))
        assertEquals(now.plusSeconds(400), released.updatedAt)
        // The ten-minute deadline still runs from creation, not from the release.
        assertThrows(TaskFailure::class.java) { released.claim("other", now.plusSeconds(600), staffRoles = setOf("housekeeper")) }
        assertEquals(TaskStatus.ESCALATED_TO_RECEPTION, released.escalate(now.plusSeconds(600)).status)
    }

    @Test fun `a task released after the self-claim window waits for reception and keeps its first escalation`() {
        val late = task().claim("staff", now.plusSeconds(1), staffRoles = setOf("housekeeper")).release(now.plusSeconds(600))
        assertEquals(listOf(TaskStatus.ESCALATED_TO_RECEPTION, now.plusSeconds(600)), listOf(late.status, late.escalatedAt))
        val escalated = task().escalate(now.plusSeconds(600))
        val again = escalated.assign("staff", now.plusSeconds(700)).release(now.plusSeconds(800))
        assertEquals(listOf(TaskStatus.ESCALATED_TO_RECEPTION, now.plusSeconds(600)), listOf(again.status, again.escalatedAt))
        assertEquals(TaskStatus.FORCE_ASSIGNED, again.assign("other", now.plusSeconds(801)).status)
    }

    @Test fun `only a held task in progress can be released or reassigned`() {
        for (closed in listOf(
            task(),
            task().claim("staff", now, staffRoles = setOf("housekeeper")).complete("staff", now),
            task().claim("staff", now, staffRoles = setOf("housekeeper")).withdraw(now),
        )) {
            assertEquals("TASK_NOT_IN_PROGRESS", assertThrows(TaskFailure::class.java) { closed.release(now) }.code)
            assertEquals("TASK_NOT_IN_PROGRESS", assertThrows(TaskFailure::class.java) { closed.reassign("other", now) }.code)
        }
    }

    @Test fun `reassignment hands the held task to someone else as a forced assignment`() {
        val held = task().claim("staff", now.plusSeconds(1), staffRoles = setOf("housekeeper"))
        val reassigned = held.reassign("other", now.plusSeconds(2))
        assertEquals(
            listOf(TaskStatus.FORCE_ASSIGNED, "other", now),
            listOf(reassigned.status, reassigned.ownerStaffId, reassigned.createdAt),
        )
        assertEquals("TASK_REASSIGN_SAME_STAFF", assertThrows(TaskFailure::class.java) { held.reassign("staff", now) }.code)
        assertEquals(TaskStatus.COMPLETED, reassigned.complete("other", now.plusSeconds(3)).status)
        assertThrows(TaskFailure::class.java) { reassigned.complete("staff", now.plusSeconds(3)) }
    }

    @Test fun `hand-over reason is trimmed, optional and bounded like a completion note`() {
        assertNull(Task.handoverReason(null))
        assertNull(Task.handoverReason("   "))
        assertEquals("Hết ca", Task.handoverReason("  Hết ca "))
        assertEquals("x".repeat(500), Task.handoverReason("x".repeat(500)))
        assertThrows(TaskFailure::class.java) { Task.handoverReason("x".repeat(501)) }
    }
}
