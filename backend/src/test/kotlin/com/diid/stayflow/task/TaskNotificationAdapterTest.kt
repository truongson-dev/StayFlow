package com.diid.stayflow.task

import com.diid.stayflow.notification.application.command.EnqueueStaffNotificationCommand
import com.diid.stayflow.notification.application.command.EnqueueWorkShiftEndingNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.CancelTaskNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueStaffNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueWorkShiftEndingNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.RelocateTaskNotificationsUseCase
import com.diid.stayflow.task.adapter.outbound.crosscontext.NotificationTaskNotificationsAdapter
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class TaskNotificationAdapterTest {
    @Test fun `notification boundary preserves scope and clips multibyte preview without splitting code points`() {
        val commands = mutableListOf<EnqueueStaffNotificationCommand>()
        val adapter =
            NotificationTaskNotificationsAdapter(
                EnqueueStaffNotificationUseCase { commands += it },
                CancelTaskNotificationsUseCase {},
                EnqueueWorkShiftEndingNotificationUseCase { error("Unused") },
                RelocateTaskNotificationsUseCase { error("Unused") },
            )
        val expiry = Instant.parse("2026-09-11T00:00:00Z")
        val inputs = listOf("Short preview", "a".repeat(798) + "😀tail", "😀".repeat(201))
        inputs.forEach { body ->
            adapter.enqueue(
                "hotel",
                "task",
                "event",
                "TASK_AVAILABLE",
                setOf("staff"),
                mapOf(
                    "title" to "Task",
                    "body" to body,
                ),
                expiry,
            )
        }
        assertEquals(listOf("Short preview", "a".repeat(798), "😀".repeat(200)), commands.map { it.body })
        commands.forEach {
            assertEquals("hotel", it.accommodationId)
            assertEquals("task", it.requestId)
            assertEquals("event", it.eventId)
            assertEquals(expiry, it.expiresAt)
            assertTrue(it.body.toByteArray(Charsets.UTF_8).size <= 800)
        }
    }

    @Test fun `task params carry the room number when the task has a room and only the content otherwise`() {
        val commands = mutableListOf<EnqueueStaffNotificationCommand>()
        val adapter =
            NotificationTaskNotificationsAdapter(
                EnqueueStaffNotificationUseCase { commands += it },
                CancelTaskNotificationsUseCase {},
                EnqueueWorkShiftEndingNotificationUseCase { error("Unused") },
                RelocateTaskNotificationsUseCase { error("Unused") },
            )
        val expiry = Instant.parse("2026-09-11T00:00:00Z")
        val clean = mapOf("title" to "Task available", "body" to "Clean after checkout")
        adapter.enqueue("hotel", "task-107", "event-107", "TASK_AVAILABLE", setOf("staff"), clean + ("roomCode" to "107"), expiry)
        adapter.enqueue("hotel", "task-lobby", "event-lobby", "TASK_AVAILABLE", setOf("staff"), clean, expiry)
        assertEquals(
            listOf(mapOf("content" to "Clean after checkout", "roomCode" to "107"), mapOf("content" to "Clean after checkout")),
            commands.map { it.params },
        )
    }

    @Test fun `shift-ending warning reaches only the holder and expires when the shift is due to end`() {
        val commands = mutableListOf<EnqueueWorkShiftEndingNotificationCommand>()
        val adapter =
            NotificationTaskNotificationsAdapter(
                EnqueueStaffNotificationUseCase { error("Unused") },
                CancelTaskNotificationsUseCase {},
                EnqueueWorkShiftEndingNotificationUseCase { commands += it },
                RelocateTaskNotificationsUseCase { error("Unused") },
            )
        val end = Instant.parse("2026-09-11T08:00:00Z")
        adapter.shiftEnding("hotel", "staff", "staff:WORK_SHIFT_ENDING:1", end, 2)
        val command = commands.single()
        assertEquals("hotel", command.accommodationId)
        assertEquals("staff", command.staffId)
        assertEquals("staff:WORK_SHIFT_ENDING:1", command.eventId)
        assertEquals(end, command.expiresAt)
        assertEquals(mapOf("expectedEndAt" to "2026-09-11T08:00:00Z", "heldTaskCount" to 2), command.params)
    }
}
