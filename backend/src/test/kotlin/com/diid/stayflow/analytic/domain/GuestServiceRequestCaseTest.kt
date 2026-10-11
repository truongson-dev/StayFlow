package com.diid.stayflow.analytic.domain

import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestCase
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestPosition
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestPosition.ABORTED
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestPosition.AWAITING_FIRST_CLAIM
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestPosition.AWAITING_RECEPTION
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestPosition.AWAITING_SECOND_CLAIM
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestPosition.ENTERING
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestPosition.IN_SERVICE
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestPosition.SUSPENDED
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProcess
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProgress
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep.ASSIGNED
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep.CANCELLED
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep.CLAIMED
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep.DISPATCHED
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep.ESCALATED
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep.REASSIGNED
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep.RELEASED
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep.REMINDED
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep.STAY_ENDED
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep.SUBMITTED
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep.WITHDRAWN
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.COMPLETE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.PI_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.REASSIGN
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.RESUME
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.START
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.SUSPEND
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class GuestServiceRequestCaseTest {
    private val now = Instant.parse("2026-09-17T00:00:00Z")
    private val events = mutableListOf<ProcessEvent>()
    private var ids = 0
    private val newId = { "id-${++ids}" }

    private fun append(drafts: List<ProcessEventDraft>) =
        drafts.forEach {
            events +=
                ProcessEvent.record(
                    newId(),
                    "stayflow",
                    "hotel",
                    "0.1",
                    GuestServiceRequestProcess.ID,
                    1,
                    "case",
                    events.size + 1,
                    it.elementId,
                    it.elementInstanceId,
                    it.lifecycle,
                    it.incomingFlowIds,
                    now,
                    it.actorId,
                    it.attributes,
                    now,
                )
        }

    private fun case() = GuestServiceRequestCase.rehydrate(events)!!

    private fun step(
        step: GuestServiceRequestStep,
        actorId: String? = null,
        staffId: String? = null,
        category: String? = null,
        previousStaffId: String? = null,
    ): List<ProcessEventDraft> {
        val from = events.size
        append(case().advance(step, GuestServiceRequestProgress("task", actorId, staffId, category, previousStaffId), newId))
        return events.drop(from).map {
            ProcessEventDraft(it.elementId, it.elementInstanceId, it.lifecycle, it.incomingFlowIds, it.actorId, it.attributes)
        }
    }

    private fun path(drafts: List<ProcessEventDraft>) =
        drafts.map { "${it.elementId}:${it.lifecycle}:${it.incomingFlowIds.joinToString()}" }

    private fun failure(block: () -> Unit) = assertThrows(AnalyticFailure::class.java) { block() }.kind

    private fun submitted() {
        append(GuestServiceRequestCase.start("stay", newId))
        step(SUBMITTED, "stay", category = "supplies")
    }

    @Test fun `processing notifications retain the guest activity and its instance through completion`() {
        submitted()
        step(CLAIMED, "worker")
        val active = events.last()
        for (signal in listOf(GuestServiceRequestStep.PROCESSING_REMINDED, GuestServiceRequestStep.PROCESSING_OVERDUE)) {
            val observation = step(signal, staffId = "worker").single()
            assertEquals(com.diid.stayflow.analytic.domain.model.ProcessLifecycle.OBSERVE, observation.lifecycle)
            assertEquals(active.elementId, observation.elementId)
            assertEquals(active.elementInstanceId, observation.elementInstanceId)
            assertEquals(IN_SERVICE, case().position)
        }
        step(GuestServiceRequestStep.COMPLETED, "worker")
        assertEquals(GuestServiceRequestPosition.COMPLETED, case().position)
        assertThrows(AnalyticFailure::class.java) { step(GuestServiceRequestStep.PROCESSING_OVERDUE) }
    }

    @Test fun `start opens the case while the guest enters the request`() {
        append(GuestServiceRequestCase.start("stay", newId))
        assertEquals(
            listOf("StartEvent_ServiceNeeded:COMPLETE:", "Task_BeginRequest:START:Flow_1"),
            path(events.map { ProcessEventDraft(it.elementId, it.elementInstanceId, it.lifecycle, it.incomingFlowIds, it.actorId) }),
        )
        assertTrue(events.all { it.actorId == "stay" })
        assertEquals(ENTERING, case().position)
        assertEquals("stay", case().guestId)
        assertNull(GuestServiceRequestCase.rehydrate(emptyList()))
    }

    @Test fun `submitted text request is broadcast and claimed then completed`() {
        append(GuestServiceRequestCase.start("stay", newId))
        val begin = events.last().elementInstanceId
        val submitted = step(SUBMITTED, "stay", category = "supplies")
        assertEquals(
            listOf(
                "Task_BeginRequest:COMPLETE:",
                "Gateway_InputMethod:COMPLETE:Flow_2",
                "Task_TypeTextRequest:START:Flow_4",
                "Task_TypeTextRequest:COMPLETE:",
                "Gateway_MergeRequestInput:COMPLETE:Flow_6",
                "Task_LocateRoomAndFilterStaff:START:Flow_7",
                "Task_LocateRoomAndFilterStaff:COMPLETE:",
                "Task_BroadcastRequest:START:Flow_8",
                "Task_BroadcastRequest:COMPLETE:",
                "Gateway_AwaitFirstClaim:COMPLETE:Flow_9",
            ),
            path(submitted),
        )
        assertEquals(begin, submitted.first().elementInstanceId)
        assertEquals(submitted[2].elementInstanceId, submitted[3].elementInstanceId)
        assertEquals(listOf("stay", "stay", "stay", "stay", "stay", null, null, null, null, null), submitted.map { it.actorId })
        assertTrue(submitted.all { it.attributes == mapOf("task_id" to "task", "category" to "supplies") })
        assertEquals(AWAITING_FIRST_CLAIM, case().position)

        assertEquals(listOf("Event_TaskClaimed:COMPLETE:Flow_10", "Task_PerformService:START:Flow_12"), path(step(CLAIMED, "housekeeper")))
        assertEquals(IN_SERVICE, case().position)
        val completed = step(GuestServiceRequestStep.COMPLETED, "housekeeper")
        assertEquals(
            listOf(
                "Task_PerformService:COMPLETE:",
                "Task_NotifyGuestCompletion:START:Flow_23",
                "Task_NotifyGuestCompletion:COMPLETE:",
                "EndEvent_RequestCompleted:COMPLETE:Flow_24",
            ),
            path(completed),
        )
        assertEquals(listOf("housekeeper", "stay", "stay", null), completed.map { it.actorId })
        assertEquals(GuestServiceRequestPosition.COMPLETED, case().position)
    }

    @Test fun `reminder then escalation waits for reception which assigns the service`() {
        submitted()
        assertEquals(
            listOf(
                "Timer_ReminderDue:COMPLETE:Flow_11",
                "Task_SendReminder:START:Flow_13",
                "Task_SendReminder:COMPLETE:",
                "Gateway_AwaitSecondClaim:COMPLETE:Flow_14",
            ),
            path(step(REMINDED)),
        )
        assertEquals(AWAITING_SECOND_CLAIM, case().position)
        assertEquals(listOf("Timer_EscalationDue:COMPLETE:Flow_16", "Task_ReceptionAssignStaff:START:Flow_18"), path(step(ESCALATED)))
        assertEquals(AWAITING_RECEPTION, case().position)
        val assigned = step(ASSIGNED, "receptionist", "housekeeper")
        assertEquals(listOf("Task_ReceptionAssignStaff:COMPLETE:", "Task_PerformService:START:Flow_17"), path(assigned))
        assertEquals(listOf("receptionist", "housekeeper"), assigned.map { it.actorId })
        assertEquals("housekeeper", assigned.first().attributes["assignee_id"])
        assertEquals(IN_SERVICE, case().position)
    }

    @Test fun `a claim after the reminder leaves the second gateway`() {
        submitted()
        step(REMINDED)
        assertEquals(listOf("Event_TaskClaimed:COMPLETE:Flow_15", "Task_PerformService:START:Flow_12"), path(step(CLAIMED, "housekeeper")))
    }

    @Test fun `escalation without a sent reminder records the reminder as skipped`() {
        submitted()
        val escalated = step(ESCALATED)
        assertEquals(
            listOf(
                "Timer_ReminderDue",
                "Task_SendReminder",
                "Task_SendReminder",
                "Gateway_AwaitSecondClaim",
                "Timer_EscalationDue",
                "Task_ReceptionAssignStaff",
            ),
            escalated.map { it.elementId },
        )
        assertEquals(List(4) { true }, escalated.take(4).map { it.attributes["reminder_skipped"] })
        assertFalse(escalated.drop(4).any { it.attributes.containsKey("reminder_skipped") })
    }

    @Test fun `reception assigning before the escalation was recorded records it first`() {
        submitted()
        assertEquals(
            listOf(
                "Timer_ReminderDue",
                "Task_SendReminder",
                "Task_SendReminder",
                "Gateway_AwaitSecondClaim",
                "Timer_EscalationDue",
                "Task_ReceptionAssignStaff",
                "Task_ReceptionAssignStaff",
                "Task_PerformService",
            ),
            step(ASSIGNED, "receptionist", "housekeeper").map { it.elementId },
        )
    }

    @Test fun `reception dispatching before the deadline records the escalation as skipped, not reached`() {
        submitted()
        val dispatched = step(DISPATCHED, "receptionist", "housekeeper")
        assertEquals(
            listOf(
                "Timer_ReminderDue",
                "Task_SendReminder",
                "Task_SendReminder",
                "Gateway_AwaitSecondClaim",
                "Timer_EscalationDue",
                "Task_ReceptionAssignStaff",
                "Task_ReceptionAssignStaff",
                "Task_PerformService",
            ),
            dispatched.map { it.elementId },
        )
        assertEquals(listOf("Timer_EscalationDue"), dispatched.filter { it.attributes["escalation_skipped"] == true }.map { it.elementId })
        assertEquals(IN_SERVICE, case().position)
    }

    @Test fun `guest cancellation aborts the instance at the waiting node`() {
        for ((setup, waiting) in listOf<Pair<() -> Unit, String>>(
            { } to "Gateway_AwaitFirstClaim",
            {
                step(REMINDED)
                Unit
            } to "Gateway_AwaitSecondClaim",
            {
                step(ESCALATED)
                Unit
            } to "Task_ReceptionAssignStaff",
        )) {
            events.clear()
            submitted()
            setup()
            val instance = events.last { it.elementId == waiting }.elementInstanceId
            assertEquals(AnalyticFailureKind.FORBIDDEN, failure { step(CANCELLED, "other-stay") })
            val aborted = step(CANCELLED, "stay").single()
            assertEquals(listOf(waiting, instance, "stay"), listOf(aborted.elementId, aborted.elementInstanceId, aborted.actorId))
            assertEquals(PI_ABORT, aborted.lifecycle)
            assertEquals(ABORTED, case().position)
        }
    }

    @Test fun `reception withdrawing a request aborts it where it waits or is served`() {
        for ((setup, node) in listOf<Pair<() -> Unit, String>>(
            { } to "Gateway_AwaitFirstClaim",
            {
                step(REMINDED)
                Unit
            } to "Gateway_AwaitSecondClaim",
            {
                step(ESCALATED)
                Unit
            } to "Task_ReceptionAssignStaff",
            {
                step(CLAIMED, "housekeeper")
                Unit
            } to "Task_PerformService",
        )) {
            events.clear()
            submitted()
            setup()
            val instance = events.last { it.elementId == node }.elementInstanceId
            assertEquals(AnalyticFailureKind.INVALID_INPUT, failure { step(WITHDRAWN) })
            val aborted = step(WITHDRAWN, "receptionist").single()
            assertEquals(listOf(node, instance, "receptionist"), listOf(aborted.elementId, aborted.elementInstanceId, aborted.actorId))
            assertEquals(PI_ABORT, aborted.lifecycle)
            assertEquals(ABORTED, case().position)
            assertEquals(AnalyticFailureKind.CONFLICT, failure { step(WITHDRAWN, "receptionist") })
        }
    }

    @Test fun `a stay that ends aborts its open request where it waits or is served, with no actor`() {
        for ((setup, node) in listOf<Pair<() -> Unit, String>>(
            { } to "Gateway_AwaitFirstClaim",
            {
                step(REMINDED)
                Unit
            } to "Gateway_AwaitSecondClaim",
            {
                step(ESCALATED)
                Unit
            } to "Task_ReceptionAssignStaff",
            {
                step(CLAIMED, "housekeeper")
                Unit
            } to "Task_PerformService",
            {
                step(CLAIMED, "housekeeper")
                step(RELEASED, "housekeeper")
                Unit
            } to "Task_PerformService",
        )) {
            events.clear()
            submitted()
            setup()
            val instance = events.last { it.elementId == node }.elementInstanceId
            val aborted = step(STAY_ENDED).single()
            assertEquals(
                listOf(node, instance, PI_ABORT, null),
                listOf(aborted.elementId, aborted.elementInstanceId, aborted.lifecycle, aborted.actorId),
            )
            assertEquals(mapOf("task_id" to "task", "reason" to "stay_ended"), aborted.attributes)
            assertEquals(ABORTED, case().position)
            assertEquals(AnalyticFailureKind.CONFLICT, failure { step(STAY_ENDED) })
        }
        assertEquals(STAY_ENDED, GuestServiceRequestStep.parse("stay_ended"))
    }

    @Test fun `an entry never submitted is abandoned at Task_BeginRequest, with no actor, and only there`() {
        append(GuestServiceRequestCase.start("stay", newId))
        val entry = events.last().elementInstanceId
        assertEquals(AnalyticFailureKind.INVALID_INPUT, failure { case().abandon(" ") })
        val aborted = case().abandon(GuestServiceRequestCase.REASON_IDLE_TIMEOUT).single()
        assertEquals(
            ProcessEventDraft("Task_BeginRequest", entry, PI_ABORT, emptyList(), null, mapOf("reason" to "idle_timeout")),
            aborted,
        )
        append(listOf(aborted))
        assertEquals(ABORTED, case().position)
        assertEquals(AnalyticFailureKind.CONFLICT, failure { case().abandon(GuestServiceRequestCase.REASON_STAY_ENDED) })
        events.clear()
        submitted()
        assertEquals(AnalyticFailureKind.CONFLICT, failure { case().abandon(GuestServiceRequestCase.REASON_STAY_ENDED) })
    }

    @Test fun `steps out of order, foreign guests and missing facts are rejected`() {
        append(GuestServiceRequestCase.start("stay", newId))
        assertEquals(AnalyticFailureKind.FORBIDDEN, failure { step(SUBMITTED, "other-stay", category = "supplies") })
        assertEquals(AnalyticFailureKind.INVALID_INPUT, failure { step(SUBMITTED, "stay") })
        assertEquals(AnalyticFailureKind.CONFLICT, failure { step(CLAIMED, "housekeeper") })
        step(SUBMITTED, "stay", category = "supplies")
        assertEquals(AnalyticFailureKind.CONFLICT, failure { step(SUBMITTED, "stay", category = "supplies") })
        assertEquals(AnalyticFailureKind.CONFLICT, failure { step(GuestServiceRequestStep.COMPLETED, "housekeeper") })
        assertEquals(AnalyticFailureKind.INVALID_INPUT, failure { step(CLAIMED) })
        assertEquals(AnalyticFailureKind.INVALID_INPUT, failure { step(ASSIGNED, "receptionist") })
        step(ESCALATED)
        assertEquals(AnalyticFailureKind.CONFLICT, failure { step(CLAIMED, "housekeeper") })
        assertEquals(AnalyticFailureKind.CONFLICT, failure { step(REMINDED) })
        assertEquals(AnalyticFailureKind.INVALID_INPUT, failure { GuestServiceRequestStep.parse("SUBMITTED") })
        assertEquals(AnalyticFailureKind.INVALID_INPUT, failure { case().requireLink("other-hotel", 1) })
        assertEquals(AnalyticFailureKind.INVALID_INPUT, failure { case().requireLink("hotel", 2) })
        case().requireLink("hotel", 1)
    }

    @Test fun `only a guest with an active stay in the accommodation starts a case`() {
        GuestServiceRequestCase.requireGuest("GUEST", "hotel", "hotel", now.plusSeconds(1), now)
        assertEquals(
            AnalyticFailureKind.FORBIDDEN,
            failure {
                GuestServiceRequestCase.requireGuest("STAFF", "hotel", "hotel", now.plusSeconds(1), now)
            },
        )
        assertEquals(
            AnalyticFailureKind.FORBIDDEN,
            failure {
                GuestServiceRequestCase.requireGuest("GUEST", "other", "hotel", now.plusSeconds(1), now)
            },
        )
        assertEquals(AnalyticFailureKind.FORBIDDEN, failure { GuestServiceRequestCase.requireGuest("GUEST", "hotel", "hotel", now, now) })
        assertEquals(AnalyticFailureKind.FORBIDDEN, failure { GuestServiceRequestCase.requireGuest("GUEST", "hotel", "hotel", null, now) })
    }

    @Test fun `a released service is suspended on the same instance and resumes when someone claims it again`() {
        submitted()
        step(CLAIMED, "housekeeper")
        val service = events.last().elementInstanceId
        val suspended = step(RELEASED, "housekeeper", previousStaffId = "housekeeper").single()
        assertEquals(
            listOf(GuestServiceRequestProcess.PERFORM_SERVICE, service, SUSPEND, "housekeeper"),
            listOf(suspended.elementId, suspended.elementInstanceId, suspended.lifecycle, suspended.actorId),
        )
        assertEquals(mapOf("task_id" to "task", "assignee_id" to null, "from_staff_id" to "housekeeper"), suspended.attributes)
        assertTrue(suspended.incomingFlowIds.isEmpty())
        assertEquals(SUSPENDED, case().position)
        // The released task keeps its creation SLA: pool deadlines firing now add nothing to the case.
        assertTrue(step(REMINDED).isEmpty())
        assertTrue(step(ESCALATED).isEmpty())
        assertEquals(SUSPENDED, case().position)
        val resumed = step(CLAIMED, "other").single()
        assertEquals(listOf(service, RESUME, "other"), listOf(resumed.elementInstanceId, resumed.lifecycle, resumed.actorId))
        assertEquals(IN_SERVICE, case().position)
        val completed = step(GuestServiceRequestStep.COMPLETED, "other")
        assertEquals(service, completed.first().elementInstanceId)
        assertEquals(GuestServiceRequestPosition.COMPLETED, case().position)
    }

    @Test fun `the shift-end sweep releases without an actor and reception assigning the suspended service resumes it`() {
        submitted()
        step(ASSIGNED, "receptionist", "housekeeper")
        val service = events.last().elementInstanceId
        val suspended = step(RELEASED, previousStaffId = "housekeeper").single()
        assertNull(suspended.actorId)
        val assigned = step(ASSIGNED, "receptionist", "other")
        assertEquals(listOf(REASSIGN to "receptionist", RESUME to "other"), assigned.map { it.lifecycle to it.actorId })
        assertTrue(assigned.all { it.elementInstanceId == service && it.incomingFlowIds.isEmpty() })
        assertEquals("other", assigned.first().attributes["assignee_id"])
        assertFalse(assigned.first().attributes.containsKey("from_staff_id"))
        assertEquals(IN_SERVICE, case().position)
    }

    @Test fun `reception reassigning a held service records who handed it to whom`() {
        submitted()
        step(CLAIMED, "housekeeper")
        val reassigned = step(REASSIGNED, "receptionist", "other", previousStaffId = "housekeeper").single()
        assertEquals(listOf(REASSIGN, "receptionist"), listOf(reassigned.lifecycle, reassigned.actorId))
        assertEquals(mapOf("task_id" to "task", "assignee_id" to "other", "from_staff_id" to "housekeeper"), reassigned.attributes)
        assertEquals(IN_SERVICE, case().position)
        assertEquals(AnalyticFailureKind.INVALID_INPUT, failure { step(REASSIGNED, "receptionist") })
        step(GuestServiceRequestStep.COMPLETED, "other")
        assertEquals(AnalyticFailureKind.CONFLICT, failure { step(RELEASED, "other") })
        assertEquals(AnalyticFailureKind.CONFLICT, failure { step(REASSIGNED, "receptionist", "housekeeper") })
    }

    @Test fun `only a served request can be released or reassigned`() {
        submitted()
        assertEquals(AnalyticFailureKind.CONFLICT, failure { step(RELEASED, "housekeeper") })
        assertEquals(AnalyticFailureKind.CONFLICT, failure { step(REASSIGNED, "receptionist", "other") })
        step(CLAIMED, "housekeeper")
        step(RELEASED, "housekeeper")
        assertEquals(AnalyticFailureKind.CONFLICT, failure { step(RELEASED, "housekeeper") })
        assertEquals(AnalyticFailureKind.CONFLICT, failure { step(REASSIGNED, "receptionist", "other") })
        assertEquals(AnalyticFailureKind.CONFLICT, failure { step(GuestServiceRequestStep.COMPLETED, "housekeeper") })
    }

    @Test fun `a suspended service is aborted where it stopped when the guest cancels or reception withdraws`() {
        for ((ending, actor) in listOf(CANCELLED to "stay", WITHDRAWN to "receptionist")) {
            events.clear()
            submitted()
            step(CLAIMED, "housekeeper")
            val service = events.last().elementInstanceId
            step(RELEASED, "housekeeper")
            val aborted = step(ending, actor).single()
            assertEquals(
                listOf(GuestServiceRequestProcess.PERFORM_SERVICE, service, PI_ABORT, actor),
                listOf(aborted.elementId, aborted.elementInstanceId, aborted.lifecycle, aborted.actorId),
            )
            assertEquals(ABORTED, case().position)
        }
    }
}
