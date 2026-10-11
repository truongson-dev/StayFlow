package com.diid.stayflow.analytic.adapter.outbound

import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessGraphReader
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestPosition
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProgress
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestStep
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessGraph
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.ATE_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.COMPLETE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.PI_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.START
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind
import com.diid.stayflow.analytic.domain.model.ProcessStep
import com.diid.stayflow.analytic.domain.model.ProcessStepOrigin
import com.diid.stayflow.analytic.domain.model.ProcessTokenWalker
import com.diid.stayflow.analytic.domain.model.WalkedGuestServiceRequestCase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

/** Version 2 of the guest request model as migration 0.1.32 seeds it, read by the real reader and walked by the real walker. */
class GuestServiceRequestProcessV2Test {
    private val reader = DomProcessGraphReader()
    private val t0 = Instant.parse("2026-11-07T08:00:00Z")

    private fun xml(
        migration: String,
        version: Int,
    ): String {
        val sql = checkNotNull(javaClass.getResourceAsStream("/db/migration/$migration")).readBytes().toString(Charsets.UTF_8)
        return Regex("'Process_GuestServiceRequest', $version, \\\$bpmn\\\$(.*?)\\\$bpmn\\\$", RegexOption.DOT_MATCHES_ALL)
            .find(sql)!!
            .groupValues[1]
    }

    private val v1 get() = reader.read("Process_GuestServiceRequest", 1, xml("V0_0_0__create_schema_and_seed_reference_data.sql", 1))
    private val v2 get() = reader.read("Process_GuestServiceRequest", 2, xml("V0_1_32__pms_navigation_run_interruptions.sql", 2))

    /** One case, as the recorder would store its events: the guest's screens step it, the task's facts advance it. */
    private inner class Case {
        val graph: ProcessGraph = v2
        val events = mutableListOf<ProcessEvent>()
        private var ids = 0
        private var clock = 0L

        private fun newId() = "i${++ids}"

        private fun at() = t0.plusSeconds(++clock * 10)

        private fun record(drafts: List<ProcessEventDraft>) {
            drafts.forEach {
                events +=
                    ProcessEvent.record(
                        "e${events.size + 1}",
                        "stayflow",
                        "hotel",
                        "0.1",
                        graph.processId,
                        graph.version,
                        "case",
                        events.size + 1,
                        it.elementId,
                        it.elementInstanceId,
                        it.lifecycle,
                        it.incomingFlowIds,
                        it.occurredAt ?: t0,
                        it.actorId,
                        it.attributes,
                        it.occurredAt ?: t0,
                    )
            }
        }

        init {
            record(WalkedGuestServiceRequestCase.start("guest", ::newId).map { it.copy(occurredAt = t0) })
            formShown()
        }

        /** The form is shown to the guest. */
        fun formShown() = record(WalkedGuestServiceRequestCase.formShown(graph, events.toList(), "guest", at(), ::newId))

        /** A step of the guest's screen. */
        fun guest(
            element: String,
            lifecycle: ProcessLifecycle,
            next: String? = null,
        ): List<ProcessEventDraft> =
            ProcessTokenWalker(graph, events.toList(), ::newId)
                .apply(ProcessStep(element, lifecycle, next), ProcessStepOrigin.CLIENT, "guest", at())
                .also { record(it) }

        fun firstPick() {
            guest("Task_BeginRequest", COMPLETE, "Task_TypeTextRequest")
            guest("Task_TypeTextRequest", START)
        }

        fun back() = guest("Task_TypeTextRequest", ATE_ABORT, "Task_BeginRequest")

        fun case() = WalkedGuestServiceRequestCase.rehydrate(graph, events.toList())!!

        /** A fact of the request's task. */
        fun fact(
            step: GuestServiceRequestStep,
            actor: String?,
            staff: String? = null,
            previous: String? = null,
        ): List<ProcessEventDraft> =
            case()
                .advance(step, GuestServiceRequestProgress("task", actor, staff, "supplies", previous), at(), ::newId)
                .also { record(it) }

        fun elements() = events.map { "${it.elementId}:${it.lifecycle}" }

        fun last() = "${events.last().elementId}:${events.last().lifecycle}"
    }

    private fun failure(block: () -> Unit) = assertThrows(AnalyticFailure::class.java) { block() }

    private fun conflict(block: () -> Unit) = assertEquals(AnalyticFailureKind.CONFLICT, failure(block).kind)

    private val submitted =
        listOf(
            "Task_TypeTextRequest:COMPLETE",
            "Gateway_MergeRequestInput:COMPLETE",
            "Task_LocateRoomAndFilterStaff:START",
            "Task_LocateRoomAndFilterStaff:COMPLETE",
            "Task_BroadcastRequest:START",
            "Task_BroadcastRequest:COMPLETE",
            "Gateway_AwaitFirstClaim:COMPLETE",
        )

    @Test
    fun `version 2 is version 1 plus the request entry, the back event and their flows, with the notice renamed`() {
        val old = v1
        val new = v2
        assertEquals(emptyList<String>(), old.nodes.map { it.id }.filter { new.node(it) == null })
        assertEquals(emptyList<String>(), old.flows.map { it.id }.filter { id -> new.flows.none { it.id == id } })
        assertEquals(
            setOf("Gateway_RequestEntry", "Event_BackFromTypeText"),
            new.nodes.map { it.id }.toSet() - old.nodes.map { it.id }.toSet(),
        )
        assertEquals(
            setOf("Flow_RequestEntry_To_Begin", "Flow_Back_TypeText_To_RequestEntry"),
            new.flows.map { it.id }.toSet() - old.flows.map { it.id }.toSet(),
        )
        old.nodes.forEach {
            assertEquals(it.kind, new.node(it.id)?.kind, it.id)
            assertEquals(it.lane, new.node(it.id)?.lane, it.id)
        }
        val back = new.node("Event_BackFromTypeText")!!
        assertEquals(ProcessNodeKind.BOUNDARY_EVENT, back.kind)
        assertEquals("Task_TypeTextRequest", back.attachedToRef)
        assertTrue(back.cancelActivity)
        assertEquals("Lane_Guest", back.lane)
        assertEquals(listOf("Event_BackFromTypeText"), new.interruptingBoundaries("Task_TypeTextRequest").map { it.id })
        assertEquals(ProcessNodeKind.EXCLUSIVE_GATEWAY, new.node("Gateway_RequestEntry")!!.kind)
        assertEquals(
            listOf("Flow_RequestEntry_To_Begin"),
            new.outgoing("Gateway_RequestEntry").map { it.id },
        )
        assertEquals(listOf("Task_BeginRequest"), new.outgoing("Gateway_RequestEntry").map { it.targetRef })
        assertEquals(listOf("Gateway_RequestEntry"), new.outgoing("StartEvent_ServiceNeeded").map { it.targetRef })
        assertEquals(listOf("Gateway_RequestEntry"), new.outgoing("Event_BackFromTypeText").map { it.targetRef })
    }

    @Test
    fun `the form shown begins the request and the first pick completes it and starts the typing`() {
        val case = Case()
        assertEquals(
            listOf(
                "StartEvent_ServiceNeeded:COMPLETE",
                "Gateway_RequestEntry:COMPLETE",
                "Task_BeginRequest:SCHEDULE",
                "Task_BeginRequest:START",
            ),
            case.elements(),
        )
        assertEquals(GuestServiceRequestPosition.ENTERING, case.case().position)
        case.firstPick()
        assertEquals(
            listOf(
                "Task_BeginRequest:COMPLETE",
                "Gateway_InputMethod:COMPLETE",
                "Task_TypeTextRequest:SCHEDULE",
                "Task_TypeTextRequest:START",
            ),
            case.elements().drop(4),
        )
        assertTrue(
            case.events
                .drop(1)
                .filter { it.elementId.startsWith("Task_") }
                .all { it.actorId == "guest" || it.actorId == null },
        )
        assertEquals(GuestServiceRequestPosition.ENTERING, case.case().position)
    }

    @Test
    fun `back from the typing aborts it into a new beginning that the form shown again starts`() {
        val case = Case()
        case.firstPick()
        val firstBegin = case.events.first { it.elementId == "Task_BeginRequest" }.elementInstanceId
        val firstTyping = case.events.first { it.elementId == "Task_TypeTextRequest" }.elementInstanceId
        case.back()
        assertEquals(
            listOf(
                "Task_TypeTextRequest:ATE_ABORT",
                "Event_BackFromTypeText:COMPLETE",
                "Gateway_RequestEntry:COMPLETE",
                "Task_BeginRequest:SCHEDULE",
            ),
            case.elements().drop(8),
        )
        assertEquals(firstTyping, case.events.first { it.lifecycle == ATE_ABORT }.elementInstanceId)
        val secondBegin = case.events.last().elementInstanceId
        assertNotEquals(firstBegin, secondBegin)
        // The token waits at the beginning again: the case is still the guest's open form.
        assertEquals(GuestServiceRequestPosition.ENTERING, case.case().position)

        case.formShown()
        assertEquals("Task_BeginRequest:START", case.last())
        assertEquals(secondBegin, case.events.last().elementInstanceId)
        case.firstPick()
        assertNotEquals(firstTyping, case.events.last().elementInstanceId)
        assertEquals("Task_TypeTextRequest:START", case.last())
    }

    @Test
    fun `back with only the beginning started has no event to send, and a completed step takes none`() {
        val case = Case()
        conflict { case.guest("Task_BeginRequest", ATE_ABORT, "Task_BeginRequest") }
        // Only a human step of the guest: the machine and the staff steps are not reported by a screen.
        conflict { case.guest("Task_LocateRoomAndFilterStaff", START) }
        conflict { case.guest("Task_PerformService", START) }
        assertEquals(4, case.events.size)
    }

    @Test
    fun `sending the request completes the typing at the task, then the machine finds the staff and broadcasts`() {
        val case = Case()
        case.firstPick()
        val drafts = case.fact(GuestServiceRequestStep.SUBMITTED, "guest")
        assertEquals(submitted, case.elements().drop(8))
        assertEquals(mapOf("task_id" to "task", "category" to "supplies"), drafts.first().attributes)
        assertEquals("guest", drafts.first().actorId)
        assertEquals(List(6) { null }, drafts.drop(1).map { it.actorId })
        assertEquals(GuestServiceRequestPosition.AWAITING_FIRST_CLAIM, case.case().position)
        // A request is sent once, and only by the guest of the case.
        conflict { case.fact(GuestServiceRequestStep.SUBMITTED, "guest") }
    }

    @Test
    fun `a task created before the screen's steps arrived still gets its typing step, started and completed at the task`() {
        val case = Case()
        case.fact(GuestServiceRequestStep.SUBMITTED, "guest")
        assertEquals(
            listOf(
                "Task_BeginRequest:COMPLETE",
                "Gateway_InputMethod:COMPLETE",
                "Task_TypeTextRequest:SCHEDULE",
                "Task_TypeTextRequest:START",
                "Task_TypeTextRequest:COMPLETE",
            ),
            case.elements().drop(4).take(5),
        )
        assertEquals(GuestServiceRequestPosition.AWAITING_FIRST_CLAIM, case.case().position)
    }

    @Test
    fun `only the guest of the case sends its request`() {
        val case = Case()
        assertEquals(AnalyticFailureKind.FORBIDDEN, failure { case.fact(GuestServiceRequestStep.SUBMITTED, "stranger") }.kind)
        assertEquals(
            AnalyticFailureKind.INVALID_INPUT,
            failure {
                case.case().advance(
                    GuestServiceRequestStep.SUBMITTED,
                    GuestServiceRequestProgress(
                        "task",
                        "guest",
                        null,
                        null,
                    ),
                    t0.plusSeconds(60),
                    {
                        "x"
                    },
                )
            }.kind,
        )
        assertEquals(4, case.events.size)
    }

    @Test
    fun `a claim starts the service, completing it schedules the notice and the guest receiving it ends the case`() {
        val case = Case()
        case.firstPick()
        case.fact(GuestServiceRequestStep.SUBMITTED, "guest")
        case.fact(GuestServiceRequestStep.CLAIMED, "hk")
        assertEquals(listOf("Task_PerformService:SCHEDULE", "Task_PerformService:START"), case.elements().takeLast(2))
        assertEquals(GuestServiceRequestPosition.IN_SERVICE, case.case().position)
        case.fact(GuestServiceRequestStep.COMPLETED, "hk")
        assertEquals(listOf("Task_PerformService:COMPLETE", "Task_NotifyGuestCompletion:SCHEDULE"), case.elements().takeLast(2))
        assertEquals(GuestServiceRequestPosition.COMPLETED, case.case().position)
        case.guest("Task_NotifyGuestCompletion", START)
        case.guest("Task_NotifyGuestCompletion", COMPLETE)
        assertEquals(
            listOf("Task_NotifyGuestCompletion:START", "Task_NotifyGuestCompletion:COMPLETE", "EndEvent_RequestCompleted:COMPLETE"),
            case.elements().takeLast(3),
        )
        assertEquals(GuestServiceRequestPosition.COMPLETED, case.case().position)
        // The case is closed: the notice cannot be received twice.
        conflict { case.guest("Task_NotifyGuestCompletion", START) }
    }

    @Test
    fun `reminder, escalation and reception's assignment schedule, start and complete the assignment step`() {
        val case = Case()
        case.firstPick()
        case.fact(GuestServiceRequestStep.SUBMITTED, "guest")
        case.fact(GuestServiceRequestStep.REMINDED, null)
        assertEquals(
            listOf(
                "Timer_ReminderDue:COMPLETE",
                "Task_SendReminder:START",
                "Task_SendReminder:COMPLETE",
                "Gateway_AwaitSecondClaim:COMPLETE",
            ),
            case.elements().takeLast(4),
        )
        case.fact(GuestServiceRequestStep.ESCALATED, null)
        assertEquals(listOf("Timer_EscalationDue:COMPLETE", "Task_ReceptionAssignStaff:SCHEDULE"), case.elements().takeLast(2))
        assertEquals(GuestServiceRequestPosition.AWAITING_RECEPTION, case.case().position)
        case.fact(GuestServiceRequestStep.ASSIGNED, "recep", "hk")
        assertEquals(
            listOf(
                "Task_ReceptionAssignStaff:START",
                "Task_ReceptionAssignStaff:COMPLETE",
                "Task_PerformService:SCHEDULE",
                "Task_PerformService:START",
            ),
            case.elements().takeLast(4),
        )
        assertEquals(listOf("recep", "recep", null, "hk"), case.events.takeLast(4).map { it.actorId })
        assertEquals("hk", case.events.last().attributes["assignee_id"])
    }

    @Test
    fun `an assignment before the escalation came due passes it first, marked as skipped, and leaves the reminder skipped`() {
        val case = Case()
        case.firstPick()
        case.fact(GuestServiceRequestStep.SUBMITTED, "guest")
        case.fact(GuestServiceRequestStep.DISPATCHED, "recep", "hk")
        val escalation = case.events.filter { it.attributes["escalation_skipped"] == true }
        assertEquals(listOf("Timer_EscalationDue"), escalation.map { it.elementId }.distinct().take(1))
        assertEquals(true, case.events.first { it.elementId == "Task_SendReminder" }.attributes["reminder_skipped"])
        assertEquals("Task_PerformService:START", case.last())
    }

    @Test
    fun `a service handed over and released stays one performed instance until it completes`() {
        val case = Case()
        case.firstPick()
        case.fact(GuestServiceRequestStep.SUBMITTED, "guest")
        case.fact(GuestServiceRequestStep.CLAIMED, "hk")
        case.fact(GuestServiceRequestStep.REASSIGNED, "recep", "other", "hk")
        case.fact(GuestServiceRequestStep.RELEASED, "other", previous = "other")
        assertEquals(GuestServiceRequestPosition.SUSPENDED, case.case().position)
        case.fact(GuestServiceRequestStep.CLAIMED, "third")
        case.fact(GuestServiceRequestStep.COMPLETED, "third")
        val performed = case.events.filter { it.elementId == "Task_PerformService" }
        assertEquals(
            listOf("SCHEDULE", "START", "REASSIGN", "SUSPEND", "RESUME", "COMPLETE"),
            performed.map { it.lifecycle.name },
        )
        assertEquals(1, performed.map { it.elementInstanceId }.distinct().size)
        assertEquals("Task_NotifyGuestCompletion:SCHEDULE", case.last())
    }

    @Test
    fun `a cancelled, withdrawn or ended request aborts where its token waits`() {
        listOf(
            Triple(GuestServiceRequestStep.CANCELLED, "guest", "Gateway_AwaitFirstClaim"),
            Triple(GuestServiceRequestStep.WITHDRAWN, "recep", "Gateway_AwaitFirstClaim"),
            Triple(GuestServiceRequestStep.STAY_ENDED, null, "Gateway_AwaitFirstClaim"),
        ).forEach { (step, actor, waiting) ->
            val case = Case()
            case.firstPick()
            case.fact(GuestServiceRequestStep.SUBMITTED, "guest")
            case.fact(step, actor)
            assertEquals("$waiting:PI_ABORT", case.last(), step.name)
            assertEquals(GuestServiceRequestPosition.ABORTED, case.case().position)
            conflict { case.fact(GuestServiceRequestStep.CLAIMED, "hk") }
        }
        val stranger = Case()
        stranger.fact(GuestServiceRequestStep.SUBMITTED, "guest")
        assertEquals(AnalyticFailureKind.FORBIDDEN, failure { stranger.fact(GuestServiceRequestStep.CANCELLED, "other") }.kind)
    }

    @Test
    fun `an abandoned form aborts at the beginning, or at the typing once the guest began it`() {
        val shown = Case()
        val drafts = shown.case().abandon("idle_timeout")
        assertEquals(listOf("Task_BeginRequest" to PI_ABORT), drafts.map { it.elementId to it.lifecycle })
        assertEquals(mapOf("reason" to "idle_timeout"), drafts.single().attributes)
        assertNull(drafts.single().actorId)
        assertEquals(shown.events.last().elementInstanceId, drafts.single().elementInstanceId)

        val typing = Case()
        typing.firstPick()
        assertEquals(listOf("Task_TypeTextRequest" to PI_ABORT), typing.case().abandon("stay_ended").map { it.elementId to it.lifecycle })

        // After "Quay lại" the token waits at a new beginning, which is what a stalled form aborts.
        val back = Case()
        back.firstPick()
        back.back()
        assertEquals(listOf("Task_BeginRequest" to PI_ABORT), back.case().abandon("idle_timeout").map { it.elementId to it.lifecycle })
        assertEquals(
            back.events.last().elementInstanceId,
            back
                .case()
                .abandon("idle_timeout")
                .single()
                .elementInstanceId,
        )

        val sent = Case()
        sent.fact(GuestServiceRequestStep.SUBMITTED, "guest")
        conflict { sent.case().abandon("idle_timeout") }
    }

    @Test
    fun `a fact reaching StayFlow after a later screen step is recorded no earlier than that step`() {
        val case = Case()
        case.firstPick()
        val latest = case.events.last().occurredAt
        val drafts =
            case.case().advance(
                GuestServiceRequestStep.SUBMITTED,
                GuestServiceRequestProgress(
                    "task",
                    "guest",
                    null,
                    "supplies",
                ),
                t0,
                {
                    "late"
                },
            )
        assertTrue(drafts.all { it.occurredAt!! >= latest })
    }
}
