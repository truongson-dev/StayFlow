package com.diid.stayflow.task

import com.diid.stayflow.task.application.port.outbound.TaskNotifications
import com.diid.stayflow.task.application.service.TaskAccess
import com.diid.stayflow.task.application.service.TaskBroadcast
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskStaff
import com.diid.stayflow.task.domain.service.TaskSlaPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Instant

class TaskAssignedNotificationTest {
    private val now = Instant.parse("2026-10-04T07:00:00Z")
    private val notifications = RecordingNotifications()
    private val access = mock(TaskAccess::class.java)
    private val broadcast = TaskBroadcast(access, notifications)

    private fun task() = Task.create("task", "hotel", null, null, TaskCategory.HOUSE_KEEPING, "Clean", "creator", "manual", now)

    @Test fun `a self claim stops the pool offers without telling the claimer`() {
        broadcast.assigned(task().claim("staff-a", now.plusSeconds(30), staffRoles = setOf("housekeeper")), "staff-a")

        assertEquals(listOf("cancel task"), notifications.calls)
    }

    @Test fun `a reminder supersedes the earlier offers of the task before it goes out`() {
        broadcast.available(task(), TaskSlaPolicy(1, 2), reminder = true)

        assertEquals(listOf("cancel task [TASK_AVAILABLE, TASK_REMINDER]", "TASK_REMINDER task []"), notifications.calls)
    }

    @Test fun `a hand-over by someone else still tells the new owner`() {
        val escalated = task().escalate(now.plusSeconds(180), TaskSlaPolicy(1, 2))
        broadcast.assigned(escalated.assign("staff-b", now.plusSeconds(200)), "reception")

        assertEquals(listOf("cancel task", "TASK_ASSIGNED task [staff-b]"), notifications.calls)
        assertEquals("task:TASK_ASSIGNED:staff-b:${now.plusSeconds(200).toEpochMilli()}", notifications.events.single())
    }

    @Test fun `handover of overdue work keeps its deadline and alerts the new owner`() {
        val claimed = task().claim("staff-a", now, TaskSlaPolicy(5, 10, true, 1, 2), staffRoles = setOf("housekeeper"))
        val overdue = claimed.processingAlert(now.plusSeconds(120), true)
        val handed = overdue.reassign("staff-b", now.plusSeconds(180))
        `when`(access.eligible(handed, "staff-b")).thenReturn(true)
        broadcast.assigned(handed, "reception")
        assertEquals(overdue.processing, handed.processing)
        assertEquals(
            listOf(
                "cancel task",
                "cancel task [TASK_PROCESSING_REMINDER]",
                "TASK_PROCESSING_OVERDUE task [staff-b]",
                "TASK_ASSIGNED task [staff-b]",
            ),
            notifications.calls,
        )
    }

    @Test fun `a finished task closes every notice of it while one that moves on closes only its offers`() {
        // R7-android-05: completed or cancelled, nobody can act on the task's hand-over or return notices any more.
        broadcast.cancel(
            task().claim("staff-a", now.plusSeconds(30), staffRoles = setOf("housekeeper")).complete("staff-a", now.plusSeconds(60)),
        )
        broadcast.cancel(task().cancel(now.plusSeconds(60)))
        broadcast.cancel(task().retract(now.plusSeconds(60)))
        broadcast.cancel(task())

        assertEquals(listOf("finished task", "finished task", "finished task", "cancel task"), notifications.calls)
    }

    @Test fun `completion closes stale notices then tells every dispatcher except the worker`() {
        val completed =
            task()
                .claim("staff-a", now.plusSeconds(30), staffRoles = setOf("housekeeper"))
                .complete("staff-a", now.plusSeconds(60))
        `when`(access.dispatchers("hotel"))
            .thenReturn(listOf(TaskStaff("reception", "Reception"), TaskStaff("manager", "Manager"), TaskStaff("staff-a", "Worker")))

        broadcast.completed(completed, "staff-a")

        assertEquals(listOf("finished task", "TASK_COMPLETED task [manager, reception]"), notifications.calls)
        assertEquals("task:TASK_COMPLETED:${now.plusSeconds(60).toEpochMilli()}", notifications.events.single())
    }

    private class RecordingNotifications : TaskNotifications {
        val calls = mutableListOf<String>()
        val events = mutableListOf<String>()

        override fun enqueue(
            scope: String,
            taskId: String,
            eventId: String,
            eventType: String,
            staffIds: Set<String>,
            payload: Map<String, String>,
            expiresAt: Instant,
        ) {
            calls += "$eventType $taskId ${staffIds.sorted()}"
            events += eventId
        }

        override fun cancel(
            scope: String,
            taskId: String,
            kinds: Set<String>,
        ) {
            calls += if (kinds.isEmpty()) "cancel $taskId" else "cancel $taskId ${kinds.sorted()}"
        }

        override fun finished(
            scope: String,
            taskId: String,
        ) {
            calls += "finished $taskId"
        }

        override fun shiftEnding(
            scope: String,
            staffId: String,
            eventId: String,
            endsAt: Instant,
            heldTaskCount: Int,
        ) = error("Unused")

        override fun relocated(
            scope: String,
            taskId: String,
            roomCode: String?,
        ) = error("Unused")
    }
}
