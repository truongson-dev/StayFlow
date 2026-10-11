package com.diid.stayflow.task

import com.diid.stayflow.task.application.port.outbound.TaskProcessCapture
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.application.service.RoomTaskIssuer
import com.diid.stayflow.task.application.service.TaskAccess
import com.diid.stayflow.task.application.service.TaskBroadcast
import com.diid.stayflow.task.application.service.TaskEscalation
import com.diid.stayflow.task.application.service.TaskHistory
import com.diid.stayflow.task.application.service.TaskProcessProgress
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskCaseKind
import com.diid.stayflow.task.domain.model.TaskProcessLink
import com.diid.stayflow.task.domain.model.TaskRoom
import com.diid.stayflow.task.domain.model.TaskStaff
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import com.diid.stayflow.task.domain.service.TaskSlaPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.mockito.Answers.RETURNS_DEFAULTS
import org.mockito.Mockito.mock
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class RoomTaskIssuerTest {
    private val now = Instant.parse("2026-10-29T04:00:00Z")
    private var onDuty = listOf(TaskStaff("housekeeper", "Housekeeper"))
    private val calls = mutableListOf<String>()
    private val steps = mutableListOf<TaskProcessStep>()
    private val saved = mutableListOf<Task>()

    private val access =
        mock(TaskAccess::class.java) { call ->
            when (call.method.name) {
                "offerPool" -> onDuty
                "requireCheckoutRoom" -> TaskRoom("room", "hotel", true, "101")
                else -> RETURNS_DEFAULTS.answer(call)
            }
        }
    private val tasks =
        mock(TaskRepository::class.java) { call ->
            if (call.method.name == "save") (call.arguments[0] as Task).also { saved.add(it) } else RETURNS_DEFAULTS.answer(call)
        }
    private val history =
        mock(TaskHistory::class.java) { call ->
            if (call.method.name == "append") {
                calls.add("${call.arguments[2]} ${call.arguments[3]}")
                null
            } else {
                RETURNS_DEFAULTS.answer(call)
            }
        }
    private val broadcast =
        mock(TaskBroadcast::class.java) { call ->
            if (call.method.name in setOf("available", "escalated")) {
                calls.add("${call.method.name} ${(call.arguments[0] as Task).status}")
                null
            } else {
                RETURNS_DEFAULTS.answer(call)
            }
        }
    private val progress = TaskProcessProgress(TaskProcessCapture { _, _, step, _, _, _, _ -> steps.add(step) })

    private val issuer =
        RoomTaskIssuer(
            access,
            tasks,
            history,
            broadcast,
            Clock.fixed(now, ZoneOffset.UTC),
            TaskSlaConfiguration { TaskSlaPolicy() },
            progress,
            TaskEscalation(tasks, history, broadcast, progress),
        )

    private fun inspection(link: TaskProcessLink? = null) =
        issuer.checkoutInspection("hotel", "room", "stay", "Inspect the room", "checkout_inspection", link)

    @Test fun `an inspection is offered to the housekeeping on duty`() {
        val task = inspection()

        assertEquals(TaskStatus.BROADCASTED, task.status)
        assertNull(task.escalatedAt)
        assertEquals(listOf("created {}", "available BROADCASTED"), calls)
        assertEquals(listOf(TaskProcessStep.SUBMITTED), steps)
    }

    @Test fun `an inspection with nobody to offer it to goes straight to reception, which is told`() {
        onDuty = emptyList()

        val task = inspection()

        assertEquals(TaskStatus.ESCALATED_TO_RECEPTION, task.status)
        assertEquals(now, task.escalatedAt)
        assertEquals(task, saved.last())
        assertEquals(
            listOf("created {}", "escalated {reason=no_staff_on_duty}", "escalated ESCALATED_TO_RECEPTION"),
            calls,
        )
        assertEquals(listOf(TaskProcessStep.SUBMITTED, TaskProcessStep.ESCALATED), steps)
    }

    @Test fun `an unstaffed inspection of a checkout case reports into that case instead of opening a new one`() {
        onDuty = emptyList()
        val link = TaskProcessLink(TaskCaseKind.CHECKOUT, "case-1")

        val task = inspection(link)

        assertEquals(link, task.processLink)
        assertEquals(TaskStatus.ESCALATED_TO_RECEPTION, task.status)
        assertEquals(listOf(TaskProcessStep.ESCALATED), steps)
    }

    @Test fun `other room work still waits for housekeeping that arrives, it is not escalated at creation`() {
        onDuty = emptyList()

        val task = issuer.issue("hotel", "room", null, "Clean the room", "checkout_finalized")

        assertEquals(TaskStatus.BROADCASTED, task.status)
        assertEquals(listOf("created {}", "available BROADCASTED"), calls)
    }
}
