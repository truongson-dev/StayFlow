package com.diid.stayflow.task

import com.diid.stayflow.analytic.application.command.RecordCheckoutInspectionProgressCommand
import com.diid.stayflow.analytic.application.command.RecordGuestServiceRequestProgressCommand
import com.diid.stayflow.analytic.application.port.inbound.RecordGuestServiceRequestProgressUseCase
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.task.adapter.outbound.crosscontext.AnalyticTaskProcessAdapter
import com.diid.stayflow.task.application.port.outbound.TaskProcessCapture
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind
import com.diid.stayflow.task.application.service.TaskProcessProgress
import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskCaseKind
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskProcessLink
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class TaskProcessAdapterTest {
    private val now = Instant.parse("2026-09-07T00:00:00Z")
    private val link = TaskProcessLink(TaskCaseKind.GUEST_REQUEST, "case")
    private val task = Task.create("task", "hotel", "room", "stay", TaskCategory.SUPPLIES, "Towels", null, "manual", now, link)

    @Test fun `task transitions become analytic progress codes for the linked case`() {
        val commands = mutableListOf<RecordGuestServiceRequestProgressCommand>()
        val adapter = AnalyticTaskProcessAdapter({ commands += it }, { error("Not a checkout case") }, { error("Not internal work") })
        TaskProcessStep.entries.forEach { adapter.record(task, link, it, "actor", "staff", "holder", now) }
        assertEquals(
            listOf(
                "submitted",
                "reminded",
                "escalated",
                "processing_reminded",
                "processing_overdue",
                "claimed",
                "assigned",
                "dispatched",
                "completed",
                "cancelled",
                "withdrawn",
                "released",
                "reassigned",
                "deferred",
                "resumed",
                "stay_ended",
                "completion_seen",
            ),
            commands.map { it.step },
        )
        assertEquals(
            RecordGuestServiceRequestProgressCommand(
                "hotel",
                "case",
                "submitted",
                "task",
                "actor",
                now,
                "staff",
                "supplies",
                "holder",
                now,
            ),
            commands.first(),
        )
    }

    @Test fun `rejected cases become stable task failures and provider errors become unavailable`() {
        for ((provider, kind) in listOf(
            AnalyticOperationFailureKind.CONFLICT to TaskOperationFailureKind.CONFLICT,
            AnalyticOperationFailureKind.INVALID_INPUT to TaskOperationFailureKind.INVALID_INPUT,
            AnalyticOperationFailureKind.FORBIDDEN to TaskOperationFailureKind.FORBIDDEN,
        )) {
            val failure =
                assertThrows(TaskOperationException::class.java) {
                    AnalyticTaskProcessAdapter(
                        { throw AnalyticOperationException("ANALYTIC_${provider.name}", provider, "private") },
                        { error("Not a checkout case") },
                        { error("Not internal work") },
                    ).record(task, link, TaskProcessStep.SUBMITTED, "stay", null, null, now)
                }
            assertEquals(kind, failure.kind)
            assertEquals("TASK_PROCESS_${kind.name}", failure.code)
        }
        assertEquals(
            TaskOperationFailureKind.UNAVAILABLE,
            assertThrows(TaskOperationException::class.java) {
                AnalyticTaskProcessAdapter({ error("database down") }, { error("database down") }, { error("database down") })
                    .record(task, link, TaskProcessStep.CLAIMED, "staff", null, null, now)
            }.kind,
        )
    }

    @Test fun `a checkout inspection reports into its room's checkout case`() {
        val checkout = TaskProcessLink(TaskCaseKind.CHECKOUT, "checkout-case")
        val inspection =
            Task.create(
                "inspection",
                "hotel",
                "room",
                "stay",
                TaskCategory.HOUSE_KEEPING,
                "Inspect",
                null,
                "checkout_inspection",
                now,
                checkout,
            )
        val commands = mutableListOf<RecordCheckoutInspectionProgressCommand>()
        AnalyticTaskProcessAdapter({ error("Not a guest request") }, { commands += it }, { error("Not internal work") })
            .record(inspection, checkout, TaskProcessStep.REASSIGNED, "lead", "staff", "holder", now)
        assertEquals(
            listOf(
                RecordCheckoutInspectionProgressCommand(
                    "hotel",
                    "checkout-case",
                    "reassigned",
                    "inspection",
                    "lead",
                    now,
                    "staff",
                    "holder",
                    now,
                ),
            ),
            commands,
        )
    }

    @Test fun `guest and checkout cases cannot be attached to internal work`() {
        val checkout = TaskProcessLink(TaskCaseKind.CHECKOUT, "checkout-case")
        Task.create(
            "inspection",
            "hotel",
            "room",
            "stay",
            TaskCategory.HOUSE_KEEPING,
            "Inspect",
            null,
            "checkout_inspection",
            now,
            checkout,
        )
        listOf("checkout_finalized", "manual").forEach { origin ->
            val createdBy = if (origin == "manual") "staff" else null
            assertThrows(TaskFailure::class.java) {
                Task.create("other", "hotel", "room", "stay", TaskCategory.HOUSE_KEEPING, "Clean", createdBy, origin, now, checkout)
            }
        }
        assertThrows(TaskFailure::class.java) {
            Task.create(
                "unstayed",
                "hotel",
                "room",
                null,
                TaskCategory.HOUSE_KEEPING,
                "Inspect",
                null,
                "checkout_inspection",
                now,
                checkout,
            )
        }
        assertEquals(TaskProcessLink(TaskCaseKind.CHECKOUT, "checkout-case"), TaskProcessLink.checkout("checkout-case"))
        assertEquals(null, TaskProcessLink.checkout(null))
    }

    @Test fun `only linked tasks are captured`() {
        val captured = mutableListOf<TaskProcessStep>()
        val progress = TaskProcessProgress(TaskProcessCapture { _, _, step, _, _, _, _ -> captured += step })
        progress.record(
            Task.create("legacy", "hotel", "room", "stay", TaskCategory.SUPPLIES, "Towels", null, "manual", now),
            TaskProcessStep.CLAIMED,
            "staff",
        )
        progress.record(task, TaskProcessStep.CLAIMED, "staff")
        assertEquals(listOf(TaskProcessStep.CLAIMED), captured)
    }
}
