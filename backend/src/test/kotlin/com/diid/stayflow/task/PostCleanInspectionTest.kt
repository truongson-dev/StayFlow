package com.diid.stayflow.task

import com.diid.stayflow.task.adapter.inbound.web.mapper.response
import com.diid.stayflow.task.adapter.outbound.persistence.domain
import com.diid.stayflow.task.adapter.outbound.persistence.entity
import com.diid.stayflow.task.application.service.result
import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskCategory
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Instant

class PostCleanInspectionTest {
    private val now = Instant.parse("2026-10-12T03:00:00Z")

    private fun cleaning() =
        Task.create(
            "clean",
            "hotel",
            "room",
            null,
            TaskCategory.HOUSE_KEEPING,
            "Clean the room",
            null,
            "checkout_finalized",
            now,
            roomStatusGeneration = 17,
        )

    @Test fun `inspection binds the completed cleaning generation and survives assignment persistence`() {
        val cleaning = cleaning().claim("cleaner", now, staffRoles = setOf("housekeeper")).complete("cleaner", now)
        val inspection = Task.inspectAfter(cleaning, "inspection", now)
        assertEquals("clean", inspection.inspectionForTaskId)
        assertEquals("manager", inspection.requiredRole)
        assertEquals("cleaner", inspection.createdByStaffId)
        assertEquals(17L, inspection.roomStatusGeneration)
        assertEquals(false, inspection.result(canClaim = false).response().stayoverHousekeeping)
        val held = inspection.claim("supervisor", now, staffRoles = setOf("manager"))
        assertEquals(held, held.entity().domain())
        assertEquals("clean", held.complete("supervisor", now).inspectionForTaskId)
    }

    @Test fun `cleaner cannot claim receive or inherit their own inspection even with manager role`() {
        val parent = cleaning().claim("cleaner", now, staffRoles = setOf("housekeeper")).complete("cleaner", now)
        val inspection = Task.inspectAfter(parent, "inspection", now)
        assertThrows<TaskFailure> { inspection.claim("cleaner", now, staffRoles = setOf("housekeeper", "manager")) }
        assertThrows<TaskFailure> { inspection.assign("cleaner", now) }
        assertThrows<TaskFailure> { inspection.claim("supervisor", now, staffRoles = setOf("manager")).reassign("cleaner", now) }
    }

    @Test fun `open cleaning or an inspection cannot generate another inspection`() {
        assertThrows<TaskFailure> { Task.inspectAfter(cleaning(), "inspection", now) }
        val parent = cleaning().claim("cleaner", now, staffRoles = setOf("housekeeper")).complete("cleaner", now)
        assertThrows<TaskFailure> { Task.inspectAfter(parent, "clean", now) }
        val inspected =
            Task
                .inspectAfter(
                    parent,
                    "inspection",
                    now,
                ).claim("supervisor", now, staffRoles = setOf("manager"))
                .complete("supervisor", now)
        assertThrows<TaskFailure> { Task.inspectAfter(inspected, "recursive", now) }
    }

    @Test fun `staff can defer an occupied-room inspection until it resumes but not a vacant-room inspection`() {
        val scheduled =
            Task
                .create(
                    "stay-clean",
                    "hotel",
                    "room",
                    "stay",
                    TaskCategory.HOUSE_KEEPING,
                    "Stayover cleaning",
                    null,
                    "scheduled_housekeeping",
                    now,
                ).claim("cleaner", now, staffRoles = setOf("housekeeper"))
                .complete("cleaner", now)
        val inspection = Task.inspectAfter(scheduled, "stay-inspection", now).claim("supervisor", now, staffRoles = setOf("manager"))
        assertEquals(true, inspection.result(canClaim = false).response().stayoverHousekeeping)
        val paused = inspection.defer(now.plusSeconds(3600), now)
        assertEquals(paused, paused.entity().domain())
        assertThrows<TaskFailure> { paused.complete("supervisor", now) }
        assertEquals(
            "completed",
            paused
                .resume(now.plusSeconds(3600))
                .complete("supervisor", now.plusSeconds(3600))
                .status.code,
        )
        val vacant =
            Task.inspectAfter(
                cleaning().claim("cleaner", now, staffRoles = setOf("housekeeper")).complete("cleaner", now),
                "vacant-inspection",
                now,
            )
        assertThrows<TaskFailure> { vacant.defer(now.plusSeconds(3600), now) }
    }

    @Test fun `failed inspection preserves its record and rework requires an independent new inspection`() {
        val clean = cleaning().claim("cleaner", now, staffRoles = setOf("housekeeper")).complete("cleaner", now)
        val inspection = Task.inspectAfter(clean, "inspection", now).claim("supervisor", now, staffRoles = setOf("manager"))
        assertThrows<TaskFailure> { inspection.rejectInspection("cleaner", now) }
        val rejected = inspection.rejectInspection("supervisor", now)
        assertEquals("cancelled_by_reception", rejected.status.code)
        assertEquals("supervisor", rejected.ownerStaffId)
        val rework = Task.recleanAfter(rejected, "rework", "Bathroom needs cleaning", now)
        assertEquals("Dọn lại sau kiểm tra: Bathroom needs cleaning", rework.content)
        assertEquals(true, rework.cleaningRework)
        assertEquals(17L, rework.roomStatusGeneration)
        assertEquals("housekeeper", rework.requiredRole)
        assertEquals(rework, rework.entity().domain())
        val inspectedAgain =
            Task.inspectAfter(
                rework.claim("cleaner", now, staffRoles = setOf("housekeeper")).complete("cleaner", now),
                "inspection-2",
                now,
            )
        assertEquals("rework", inspectedAgain.inspectionForTaskId)
        assertEquals("manager", inspectedAgain.requiredRole)
        assertThrows<TaskFailure> { inspectedAgain.claim("cleaner", now, staffRoles = setOf("housekeeper", "manager")) }
    }

    @Test fun `a rejection without a reason asks to clean the whole room again`() {
        val clean = cleaning().claim("cleaner", now, staffRoles = setOf("housekeeper")).complete("cleaner", now)
        val rejected =
            Task
                .inspectAfter(
                    clean,
                    "inspection",
                    now,
                ).claim("supervisor", now, staffRoles = setOf("manager"))
                .rejectInspection("supervisor", now)
        for (reason in listOf(null, "", "  ")) {
            assertEquals("Dọn lại phòng", Task.reworkContent(reason))
            assertEquals("Dọn lại phòng", Task.recleanAfter(rejected, "rework", reason, now).content)
        }
        assertEquals("Dọn lại sau kiểm tra: Bathroom", Task.reworkContent(" Bathroom "))
    }
}
