package com.diid.stayflow.task

import com.diid.stayflow.task.application.command.AssignTaskCommand
import com.diid.stayflow.task.application.command.TaskCommand
import com.diid.stayflow.task.application.port.outbound.TaskDeadlineFailures
import com.diid.stayflow.task.application.port.outbound.TaskProcessCapture
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.ReadTaskNotificationEligibilityQuery
import com.diid.stayflow.task.application.service.AssignTaskService
import com.diid.stayflow.task.application.service.ClaimTaskService
import com.diid.stayflow.task.application.service.ProcessTaskDeadlinesService
import com.diid.stayflow.task.application.service.ReadTaskNotificationDeliveryPolicyService
import com.diid.stayflow.task.application.service.TaskAccess
import com.diid.stayflow.task.application.service.TaskBroadcast
import com.diid.stayflow.task.application.service.TaskClaimFacts
import com.diid.stayflow.task.application.service.TaskDeferrals
import com.diid.stayflow.task.application.service.TaskEscalation
import com.diid.stayflow.task.application.service.TaskHistory
import com.diid.stayflow.task.application.service.TaskProcessProgress
import com.diid.stayflow.task.application.service.page
import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskCaseKind
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskDeadlineCandidate
import com.diid.stayflow.task.domain.model.TaskDeadlineCursor
import com.diid.stayflow.task.domain.model.TaskListFilter
import com.diid.stayflow.task.domain.model.TaskProcessLink
import com.diid.stayflow.task.domain.model.TaskStaff
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import com.diid.stayflow.task.domain.service.TaskSlaPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.after
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.only
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class TaskDynamicSlaTest {
    private val now = Instant.parse("2026-09-08T12:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val work =
        object : TaskUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()

            override fun afterCommit(block: () -> Unit) = block()

            override fun afterRollback(block: () -> Unit) = Unit
        }
    private val history = mock(TaskHistory::class.java)
    private val broadcast = mock(TaskBroadcast::class.java)
    private val process = TaskProcessProgress(TaskProcessCapture { _, _, _, _, _, _, _ -> error("Unlinked tasks are never captured") })

    private fun task(
        id: String = "task",
        scope: String = "hotel",
        ageSeconds: Long = 360,
    ) = Task.create(id, scope, null, null, TaskCategory.HOUSE_KEEPING, "Clean", "creator", "manual", now.minusSeconds(ageSeconds))

    private fun scheduler(
        tasks: MemoryTasks,
        configuration: TaskSlaConfiguration,
        progress: TaskProcessProgress = process,
    ) = ProcessTaskDeadlinesService(
        work,
        tasks,
        history,
        broadcast,
        clock,
        TaskDeadlineFailures { _, failure -> throw failure },
        configuration,
        progress,
        TaskDeferrals(tasks, history, broadcast, configuration, progress),
        TaskEscalation(tasks, history, broadcast, progress),
    )

    @Test fun `custom policy owns exact boundaries and disabled reminder retains escalation`() {
        val sla = TaskSlaPolicy(2, 4)
        assertFalse(sla.reminderDue(now, now.plusSeconds(119)))
        assertTrue(sla.reminderDue(now, now.plusSeconds(120)))
        assertFalse(sla.escalationDue(now, now.plusSeconds(239)))
        assertTrue(sla.escalationDue(now, now.plusSeconds(240)))
        assertFalse(sla.reminderDue(now, now.plusSeconds(240)))
        assertFalse(sla.copy(reminderEnabled = false).reminderDue(now, now.plusSeconds(180)))
        assertTrue(sla.copy(reminderEnabled = false).escalationDue(now, now.plusSeconds(240)))
        assertThrows(TaskFailure::class.java) { TaskSlaPolicy(0, 4) }
        assertThrows(TaskFailure::class.java) { TaskSlaPolicy(4, 4) }
    }

    @Test fun `shortening and lengthening change only remaining unowned pool deadlines`() {
        val task = task()
        val shorter = TaskSlaPolicy(1, 2)
        val longer = TaskSlaPolicy(10, 20)
        assertThrows(TaskFailure::class.java) { task.claim("staff", now, shorter, staffRoles = setOf("housekeeper")) }
        assertEquals(TaskStatus.CLAIMED, task.claim("staff", now, longer, staffRoles = setOf("housekeeper")).status)
        assertTrue(task.dispatchedEarly(longer, now))
        assertFalse(task.dispatchedEarly(shorter, now))
        val escalated = task.escalate(now, shorter)
        assertFalse(escalated.dispatchedEarly(longer, now))
        assertThrows(TaskFailure::class.java) { escalated.claim("staff", now, longer, staffRoles = setOf("housekeeper")) }
        val claimed = task.claim("staff", now, longer, staffRoles = setOf("housekeeper"))
        assertThrows(TaskFailure::class.java) { claimed.escalate(now, shorter) }
        assertThrows(TaskFailure::class.java) { claimed.remind(now, shorter) }
    }

    @Test fun `scheduler uses each hotel policy and rechecks only due tasks under lock`() {
        val slow = task("slow", "a")
        val fast = task("fast", "b")
        val tasks = MemoryTasks(slow, fast)
        val reads = mutableListOf<String>()
        val configuration =
            TaskSlaConfiguration { scope ->
                reads += scope
                if (scope ==
                    "a"
                ) {
                    TaskSlaPolicy(10, 20)
                } else {
                    TaskSlaPolicy(1, 2)
                }
            }
        assertEquals(1, scheduler(tasks, configuration).execute())
        assertEquals(TaskStatus.BROADCASTED, tasks.rows.getValue("slow").status)
        assertEquals(TaskStatus.ESCALATED_TO_RECEPTION, tasks.rows.getValue("fast").status)
        assertEquals(listOf("a", "b", "b"), reads)
        assertEquals(listOf("fast"), tasks.locked)
    }

    @Test fun `scheduler rechecks configuration after task lock and does not apply old cutoff`() {
        val tasks = MemoryTasks(task())
        var sla = TaskSlaPolicy(1, 2)
        tasks.afterLock = { sla = TaskSlaPolicy(10, 20) }
        assertEquals(0, scheduler(tasks, TaskSlaConfiguration { sla }).execute())
        assertEquals(TaskStatus.BROADCASTED, tasks.rows.getValue("task").status)
        verifyNoInteractions(history, broadcast)
    }

    @Test fun `flag off then on sends one overdue reminder and never resends it`() {
        val tasks = MemoryTasks(task())
        var sla = TaskSlaPolicy(5, 10, false)
        val service = scheduler(tasks, TaskSlaConfiguration { sla })
        assertEquals(0, service.execute())
        sla = sla.copy(reminderEnabled = true)
        assertEquals(1, service.execute())
        val reminded = tasks.rows.getValue("task")
        assertEquals(now, reminded.remindedAt)
        assertEquals(0, service.execute())
        sla = sla.copy(reminderEnabled = false)
        assertEquals(0, service.execute())
        sla = sla.copy(reminderEnabled = true)
        assertEquals(0, service.execute())
        verify(broadcast).available(reminded, sla, true)
        sla = TaskSlaPolicy(1, 2, false)
        assertEquals(1, service.execute())
        assertEquals(TaskStatus.ESCALATED_TO_RECEPTION, tasks.rows.getValue("task").status)
    }

    @Test fun `rotating page passes over more than one hundred not due tasks and wraps for new earlier tasks`() {
        val slow = (1..101).map { task("a-%03d".format(it), "a") }
        val tasks = MemoryTasks(*(slow + task("z", "z")).toTypedArray())
        val service = scheduler(tasks, TaskSlaConfiguration { if (it == "a") TaskSlaPolicy(10, 20) else TaskSlaPolicy(1, 2) })
        assertEquals(0, service.execute())
        assertEquals(1, service.execute())
        assertEquals(TaskStatus.ESCALATED_TO_RECEPTION, tasks.rows.getValue("z").status)
        tasks.rows["new"] = task("new", "0")
        assertEquals(1, service.execute())
        assertEquals(TaskStatus.ESCALATED_TO_RECEPTION, tasks.rows.getValue("new").status)
        assertTrue(tasks.pageSizes.all { it <= 100 })
    }

    @Test fun `released work gets waiting reminders while its original processing deadline remains unchanged`() {
        val accepted = task().claim("worker", now.minusSeconds(180), TaskSlaPolicy(5, 10, true, 1, 2), staffRoles = setOf("housekeeper"))
        val released = accepted.release(now.minusSeconds(120), TaskSlaPolicy(5, 10))
        val tasks = MemoryTasks(released)
        val service = scheduler(tasks, TaskSlaConfiguration { TaskSlaPolicy(5, 10) })
        assertEquals(1, service.execute())
        val saved = tasks.rows.getValue("task")
        assertNull(saved.ownerStaffId)
        assertEquals(now, saved.remindedAt)
        assertEquals(accepted.processing, saved.processing)
        verify(broadcast, never()).processing(saved, true)
        assertThrows(TaskFailure::class.java) { saved.processingAlert(now, true) }
    }

    @Test fun `processing discovery rereads a concurrently released holder before emitting an observation`() {
        val accepted = task().claim("worker", now.minusSeconds(180), TaskSlaPolicy(5, 10, true, 1, 2), staffRoles = setOf("housekeeper"))
        val tasks = MemoryTasks(accepted)
        tasks.afterLock = { tasks.rows["task"] = accepted.release(now.minusSeconds(120), TaskSlaPolicy(5, 10)) }
        val service = scheduler(tasks, TaskSlaConfiguration { TaskSlaPolicy(5, 10) })
        assertEquals(1, service.execute())
        val saved = tasks.rows.getValue("task")
        assertNull(saved.ownerStaffId)
        assertEquals(now, saved.remindedAt)
        assertEquals(accepted.processing, saved.processing)
    }

    @Test fun `processing sweep uses captured deadline and preserves holder with one overdue alert`() {
        val accepted = task().claim("staff", now.minusSeconds(180), TaskSlaPolicy(5, 10, true, 1, 2), staffRoles = setOf("housekeeper"))
        val tasks = MemoryTasks(accepted)
        // Changed policy cannot postpone the already accepted deadline.
        val service = scheduler(tasks, TaskSlaConfiguration { TaskSlaPolicy(5, 10, true, 30, 60) })
        assertEquals(1, service.execute())
        val saved = tasks.rows.getValue("task")
        assertEquals("staff", saved.ownerStaffId)
        assertEquals(TaskStatus.CLAIMED, saved.status)
        assertEquals(now, saved.processing?.escalatedAt)
        assertNull(saved.processing?.remindedAt)
        verify(broadcast).processing(saved, true)
        assertEquals(0, service.execute())
    }

    @Test fun `linked work emits one processing observation without an unclaimed escalation transition`() {
        val linked =
            Task
                .create(
                    "task",
                    "hotel",
                    null,
                    null,
                    TaskCategory.HOUSE_KEEPING,
                    "Clean",
                    "creator",
                    "manual",
                    now.minusSeconds(360),
                    processLink =
                        TaskProcessLink(TaskCaseKind.OWN_WORK, "task"),
                ).claim("worker", now.minusSeconds(180), TaskSlaPolicy(5, 10, true, 1, 2), staffRoles = setOf("housekeeper"))
        val captured = mutableListOf<com.diid.stayflow.task.application.port.outbound.TaskProcessStep>()
        val progress =
            TaskProcessProgress(
                TaskProcessCapture { saved, _, step, actor, staff, _, _ ->
                    assertEquals("worker", saved.ownerStaffId)
                    assertNull(actor)
                    assertEquals("worker", staff)
                    captured += step
                },
            )
        val service = scheduler(MemoryTasks(linked), TaskSlaConfiguration { TaskSlaPolicy() }, progress)
        assertEquals(1, service.execute())
        assertEquals(0, service.execute())
        assertEquals(listOf(com.diid.stayflow.task.application.port.outbound.TaskProcessStep.PROCESSING_OVERDUE), captured)
    }

    @Test fun `processing reminder honors switch without disabling overdue detection`() {
        val accepted = task().claim("staff", now.minusSeconds(180), TaskSlaPolicy(5, 10, true, 1, 5), staffRoles = setOf("housekeeper"))
        val tasks = MemoryTasks(accepted)
        var policy = TaskSlaPolicy(reminderEnabled = false)
        val service = scheduler(tasks, TaskSlaConfiguration { policy })
        assertEquals(0, service.execute())
        policy = policy.copy(reminderEnabled = true)
        assertEquals(1, service.execute())
        val saved = tasks.rows.getValue("task")
        assertEquals(now, saved.processing?.remindedAt)
        assertEquals("staff", saved.ownerStaffId)
        verify(broadcast).processing(saved, false)
        assertEquals(0, service.execute())
    }

    @Test fun `processing delivery follows current holder and stops after completion`() {
        val accepted = task().claim("staff", now.minusSeconds(180), TaskSlaPolicy(5, 10, true, 1, 2), staffRoles = setOf("housekeeper"))
        val overdue = accepted.processingAlert(now, true)
        val tasks = MemoryTasks(overdue)
        val access = mock(TaskAccess::class.java)
        `when`(access.eligible(overdue, "staff")).thenReturn(true)
        `when`(access.dispatchers("hotel")).thenReturn(listOf(TaskStaff("manager", "Manager")))
        val policy = ReadTaskNotificationDeliveryPolicyService(work, tasks, access, clock, TaskSlaConfiguration { TaskSlaPolicy() })

        fun eligible(
            id: String,
            kind: String = "TASK_PROCESSING_OVERDUE",
        ) = policy.execute(ReadTaskNotificationEligibilityQuery("hotel", "task", id, kind)).eligible
        assertTrue(eligible("staff"))
        assertTrue(eligible("manager"))
        assertFalse(eligible("unrelated"))
        assertFalse(eligible("staff", "TASK_PROCESSING_REMINDER"))
        val handed = overdue.reassign("next", now.plusSeconds(1))
        tasks.rows["task"] = handed
        `when`(access.eligible(handed, "next")).thenReturn(true)
        assertFalse(eligible("staff"))
        assertTrue(eligible("next"))
        tasks.rows["task"] = handed.complete("next", now.plusSeconds(2))
        assertFalse(eligible("next"))
        assertFalse(eligible("manager"))
    }

    @Test fun `first escalated assignment captures processing policy while assigned delivery stays independent`() {
        val task = task().escalate(now, TaskSlaPolicy(1, 2))
        val tasks = MemoryTasks(task)
        val access = mock(TaskAccess::class.java)
        val actor = TaskActor("STAFF", "reception", "hotel")
        `when`(access.actor("hotel")).thenReturn(actor)
        `when`(access.claimFacts(actor, "hotel")).thenReturn(mock(TaskClaimFacts::class.java))
        `when`(access.dispatchPool(task)).thenReturn(listOf(TaskStaff("staff", "Staff")))
        var available = true
        var reads = 0
        val configuration =
            TaskSlaConfiguration {
                check(available) { "Configuration is unavailable" }
                reads++
                TaskSlaPolicy(processingReminderMinutes = 15, processingEscalationMinutes = 45)
            }
        val assigned =
            AssignTaskService(
                work,
                access,
                tasks,
                history,
                broadcast,
                clock,
                configuration,
                process,
            ).execute(AssignTaskCommand("hotel", "task", "staff"))
        assertEquals("force_assigned", assigned.status)
        assertEquals(1, reads)
        assertEquals(
            now.plusSeconds(45 * 60),
            tasks.rows
                .getValue("task")
                .processing
                ?.deadlineAt,
        )
        available = false
        `when`(access.pool(tasks.rows.getValue("task"), "task.task.complete")).thenReturn(listOf(TaskStaff("staff", "Staff")))
        val policy =
            ReadTaskNotificationDeliveryPolicyService(work, tasks, access, clock, configuration)
                .execute(ReadTaskNotificationEligibilityQuery("hotel", "task", "staff", "TASK_ASSIGNED"))
        assertTrue(policy.eligible)
        assertNull(policy.expiresAt)
    }

    @Test fun `claim reads latest configuration after lock once per operation`() {
        val task = task()
        val tasks = MemoryTasks(task)
        var sla = TaskSlaPolicy(1, 2)
        var reads = 0
        tasks.afterLock = { sla = TaskSlaPolicy(10, 20) }
        val access = mock(TaskAccess::class.java)
        val actor = TaskActor("STAFF", "staff", "hotel")
        `when`(access.actor("hotel")).thenReturn(actor)
        `when`(access.claimFacts(actor, "hotel")).thenReturn(mock(TaskClaimFacts::class.java))
        `when`(access.eligible(task, "staff")).thenReturn(true)
        val result =
            ClaimTaskService(
                work,
                access,
                tasks,
                history,
                broadcast,
                clock,
                TaskSlaConfiguration {
                    reads++
                    sla
                },
                process,
            ).execute(TaskCommand("hotel", "task"))
        assertEquals("claimed", result.status)
        assertEquals(1, reads)
    }

    @Test fun `notification delivery rechecks dynamic expiry reminder timing flag and staff eligibility`() {
        val task = task().remind(now, TaskSlaPolicy())
        val tasks = MemoryTasks(task)
        var sla = TaskSlaPolicy(5, 20)
        val access = mock(TaskAccess::class.java)
        `when`(access.pool(task)).thenReturn(listOf(TaskStaff("staff", "Staff")))
        val service = ReadTaskNotificationDeliveryPolicyService(work, tasks, access, clock, TaskSlaConfiguration { sla })
        val query = ReadTaskNotificationEligibilityQuery("hotel", "task", "staff", "TASK_REMINDER")
        val initial = service.execute(query)
        assertTrue(initial.eligible)
        assertEquals(task.createdAt.plusSeconds(1200), initial.expiresAt)
        sla = sla.copy(reminderEnabled = false)
        assertFalse(service.execute(query).eligible)
        assertTrue(service.execute(query.copy(kind = "TASK_AVAILABLE")).eligible)
        sla = TaskSlaPolicy(10, 20)
        assertFalse(service.execute(query).eligible)
        sla = TaskSlaPolicy(1, 2)
        assertFalse(service.execute(query.copy(kind = "TASK_AVAILABLE")).eligible)
        sla = TaskSlaPolicy()
        assertFalse(service.execute(query.copy(staffId = "other")).eligible)
    }

    private class MemoryTasks(
        vararg initial: Task,
    ) : TaskRepository {
        val rows = initial.associateBy { it.id }.toMutableMap()
        var afterLock: () -> Unit = {}
        val locked = mutableListOf<String>()
        val pageSizes = mutableListOf<Int>()

        override fun find(
            scope: String,
            id: String,
            lock: Boolean,
        ): Task? {
            if (lock) {
                locked += id
                afterLock()
            }
            return rows[id]?.takeIf { it.accommodationId == scope }
        }

        override fun delete(
            scope: String,
            id: String,
        ) {
            rows.remove(id)
        }

        override fun findAll(
            scope: String,
            ids: Set<String>,
        ) = rows.values.filter { it.accommodationId == scope && it.id in ids }

        override fun lockOrigin(
            scope: String,
            reservationId: String,
            origin: String,
        ) = Unit

        override fun latestForOrigins(
            scope: String,
            reservationIds: Set<String>,
            origin: String,
        ): List<Task> = reservationIds.mapNotNull { latestForOrigin(scope, it, origin) }

        override fun latestForOrigin(
            scope: String,
            reservationId: String,
            origin: String,
        ): Task? = error("Unused")

        override fun openCleaningForRoom(
            scope: String,
            roomId: String,
        ): List<Task> = error("Not used by SLA tests")

        override fun save(task: Task): Task {
            rows[task.id] = task
            return task
        }

        override fun deadlineCandidates(
            after: TaskDeadlineCursor?,
            limit: Int,
        ): List<TaskDeadlineCandidate> =
            rows.values
                .filter {
                    (it.ownerStaffId == null && it.status == TaskStatus.BROADCASTED) ||
                        (!it.terminal && it.processing != null && it.processing.escalatedAt == null)
                }.filter {
                    after == null || it.accommodationId > after.accommodationId ||
                        (it.accommodationId == after.accommodationId && it.id > after.taskId)
                }.sortedWith(compareBy<Task> { it.accommodationId }.thenBy { it.id })
                .take(limit)
                .map { TaskDeadlineCandidate(it.accommodationId, it.id, it.createdAt, it.remindedAt, it.processing) }
                .also { pageSizes += it.size }

        override fun list(
            scope: String,
            reservationId: String?,
            staffId: String?,
            categories: Set<String>?,
            offset: Int,
            limit: Int,
            filter: com.diid.stayflow.task.domain.model.TaskListFilter,
        ): List<Task> = error("Unused")

        override fun held(
            scope: String,
            staffId: String,
        ): List<Task> = error("Unused")

        override fun openForStay(
            scope: String,
            reservationId: String,
            roomId: String?,
        ): List<Task> = error("Unused")

        override fun holderCandidates(
            after: TaskDeadlineCursor?,
            limit: Int,
        ): List<com.diid.stayflow.task.domain.model.TaskHolderCandidate> = error("Unused")
    }
}
