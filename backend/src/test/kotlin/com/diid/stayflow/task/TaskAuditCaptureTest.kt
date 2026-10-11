package com.diid.stayflow.task

import com.diid.stayflow.task.application.port.outbound.TaskAudit
import com.diid.stayflow.task.application.port.outbound.TaskAuditEvent
import com.diid.stayflow.task.application.service.TaskHistory
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskActivity
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.port.outbound.TaskActivityRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class TaskAuditCaptureTest {
    private val now = Instant.parse("2026-10-18T01:00:00Z")
    private val activities = Activities()
    private val events = mutableListOf<TaskAuditEvent>()
    private val history = TaskHistory(activities, TaskAudit(events::add))

    @Test fun `owner remains the actor even though legacy staff history cannot represent owners`() {
        val before = Task.create("task", "hotel", "room", "stay", TaskCategory.HOUSE_KEEPING, "private text", null, "manual", now)
        val after = before.assign("housekeeper", now.plusSeconds(1))
        history.append(after, TaskActor("OWNER", "owner", "hotel"), "assign", previous = before)
        val event = events.single()
        assertEquals("OWNER", event.actorType)
        assertEquals("owner", event.actorId)
        assertEquals(mapOf("before" to before.status.name, "after" to after.status.name), event.changes["status"])
        assertEquals(mapOf("before" to null, "after" to "housekeeper"), event.changes["ownerStaffId"])
        assertTrue(event.links.containsAll(listOf("room" to "room", "reservation" to "stay")))
        assertEquals("task-history:${activities.rows.single().id}", event.deduplicationKey)
    }

    @Test fun `audit excludes free text content and unknown fields while retaining edit evidence identifiers`() {
        val task = Task.create("task", "hotel", "room", null, TaskCategory.OTHER, "old private text", "staff", "manual", now)
        val after = task.editContent("new private text", task.updatedAt, now.plusSeconds(1))
        history.append(
            after,
            TaskActor("STAFF", "staff", "hotel"),
            "edited",
            mapOf(
                "content" to "new private text",
                "previousContent" to "old private text",
                "documentNumber" to "secret",
                "addedAttachmentIds" to "attachment",
            ),
            previous = task,
        )
        val event = events.single()
        assertFalse(event.details.toString().contains("private text"))
        assertFalse(event.details.containsKey("documentNumber"))
        assertEquals("attachment", event.details["addedAttachmentIds"])
        assertEquals(mapOf("changed" to true), event.changes["content"])
    }

    @Test fun `system lifecycle is explicit and audit failures are not swallowed`() {
        val task = Task.create("task", "hotel", "room", "stay", TaskCategory.HOUSE_KEEPING, "Clean", null, "manual", now)
        history.append(task, null, "reminded")
        assertEquals("SYSTEM", events.single().actorType)
        val failing = TaskHistory(activities, TaskAudit { error("audit unavailable") })
        assertThrows(IllegalStateException::class.java) { failing.append(task, null, "reminded") }
    }

    private class Activities : TaskActivityRepository {
        val rows = mutableListOf<TaskActivity>()

        override fun append(activity: TaskActivity) {
            rows.add(activity)
        }

        override fun removedAttachmentIds(
            scope: String,
            taskId: String,
        ): Set<String> = emptySet()

        override fun latestEdits(
            scope: String,
            taskIds: Set<String>,
        ): Map<String, TaskActivity> = emptyMap()

        override fun list(
            scope: String,
            taskId: String,
            offset: Int,
            limit: Int,
        ): List<TaskActivity> = rows.drop(offset).take(limit)
    }
}
