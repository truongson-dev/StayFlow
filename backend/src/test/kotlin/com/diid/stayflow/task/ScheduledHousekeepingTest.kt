package com.diid.stayflow.task

import com.diid.stayflow.task.application.command.CreateScheduledHousekeepingCommand
import com.diid.stayflow.task.application.port.outbound.TaskHousekeepingConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskHousekeepingPolicy
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.service.CreateScheduledHousekeepingService
import com.diid.stayflow.task.application.service.RoomTaskIssuer
import com.diid.stayflow.task.application.service.TaskAccess
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskProcessLink
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import com.diid.stayflow.task.domain.service.HousekeepingSchedule
import com.diid.stayflow.task.domain.service.ScheduledHousekeepingIdentity
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset

class ScheduledHousekeepingTest {
    private val now = Instant.parse("2026-10-12T04:00:00Z")
    private val date = LocalDate.parse("2026-10-12")
    private val tasks = mock(TaskRepository::class.java)
    private val access = mock(TaskAccess::class.java)
    private val issuer = mock(RoomTaskIssuer::class.java)
    private val work =
        object : TaskUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()

            override fun afterRollback(block: () -> Unit) = Unit

            override fun afterCommit(block: () -> Unit) = block()
        }
    private val command =
        CreateScheduledHousekeepingCommand(
            "hotel",
            "stay",
            "room",
            Instant.parse("2026-10-10T06:00:00Z"),
            Instant.parse("2026-10-14T05:00:00Z"),
            false,
            ZoneId.of("Asia/Ho_Chi_Minh"),
        )

    private fun service(enabled: Boolean = true) =
        CreateScheduledHousekeepingService(
            work,
            tasks,
            TaskHousekeepingConfiguration {
                TaskHousekeepingPolicy(HousekeepingSchedule(enabled, 1, LocalTime.of(10, 0)), false)
            },
            access,
            issuer,
            Clock.fixed(now, ZoneOffset.UTC),
        )

    @Test fun `off and checkout never create or lock work`() {
        assertFalse(service(false).execute(command))
        assertFalse(service().execute(command.copy(checkoutStarted = true)))
        verifyNoInteractions(tasks, access, issuer)
    }

    @Test fun `cancelled visit stays cancelled when scheduler retries`() {
        val id = ScheduledHousekeepingIdentity.taskId("hotel", "stay", "room", date)
        val cancelled =
            Task
                .create(
                    id,
                    "hotel",
                    "room",
                    "stay",
                    TaskCategory.HOUSE_KEEPING,
                    "Daily cleaning",
                    null,
                    "scheduled_housekeeping",
                    now,
                    TaskProcessLink.staffTask(id),
                ).retract(now)
        `when`(tasks.find("hotel", id)).thenReturn(cancelled)
        assertFalse(service().execute(command))
        verify(tasks).lockOrigin("hotel", "stay", "scheduled_housekeeping")
        verifyNoInteractions(access, issuer)
    }

    @Test fun `new due visit uses scoped daily identity and validates active room`() {
        val id = ScheduledHousekeepingIdentity.taskId("hotel", "stay", "room", date)
        `when`(access.includes("hotel", "task.task.create")).thenReturn(true)
        assertTrue(service().execute(command))
        verify(access).requireScope("hotel")
        verify(access).requireRoom("hotel", "room")
        verify(issuer).issue("hotel", "room", "stay", "Dọn phòng lưu trú theo lịch ngày $date.", "scheduled_housekeeping", null, id)
    }

    @Test fun `a plan without tasks or no usable plan schedules no visit`() {
        assertFalse(service().execute(command))
        verify(access).includes("hotel", "task.task.create")
        verifyNoInteractions(issuer)
    }

    @Test fun `unfinished previous day cleaning prevents stacking another task`() {
        val previous =
            Task.create(
                "previous",
                "hotel",
                "room",
                "stay",
                TaskCategory.HOUSE_KEEPING,
                "Daily cleaning",
                null,
                "scheduled_housekeeping",
                now.minusSeconds(86400),
                TaskProcessLink.staffTask("previous"),
            )
        `when`(tasks.openForStay("hotel", "stay", "room")).thenReturn(listOf(previous))
        assertFalse(service().execute(command))
        verifyNoInteractions(access, issuer)
    }

    @Test fun `identity cannot collide across scopes days or room moves`() {
        val id = ScheduledHousekeepingIdentity.taskId("hotel", "stay", "room", date)
        assertEquals(id, ScheduledHousekeepingIdentity.taskId("hotel", "stay", "room", date))
        assertNotEquals(id, ScheduledHousekeepingIdentity.taskId("other", "stay", "room", date))
        assertNotEquals(id, ScheduledHousekeepingIdentity.taskId("hotel", "stay", "new-room", date))
        assertNotEquals(id, ScheduledHousekeepingIdentity.taskId("hotel", "stay", "room", date.plusDays(1)))
        assertNotEquals(
            ScheduledHousekeepingIdentity.taskId("a:b", "c", "room", date),
            ScheduledHousekeepingIdentity.taskId("a", "b:c", "room", date),
        )
    }
}
