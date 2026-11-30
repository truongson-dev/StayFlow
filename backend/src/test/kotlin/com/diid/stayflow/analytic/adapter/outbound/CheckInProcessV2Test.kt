package com.diid.stayflow.analytic.adapter.outbound

import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessGraphReader
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.CheckInCase
import com.diid.stayflow.analytic.domain.model.CheckInDeclaration
import com.diid.stayflow.analytic.domain.model.CheckInFacts
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessGraph
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.ATE_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.COMPLETE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.SCHEDULE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.START
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind
import com.diid.stayflow.analytic.domain.model.ProcessStep
import com.diid.stayflow.analytic.domain.model.ProcessStepOrigin
import com.diid.stayflow.analytic.domain.model.ProcessTokenWalker
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

/** Version 2 of the check-in model as migration 0.1.32 seeds it, read by the real reader and walked by the real walker. */
class CheckInProcessV2Test {
    private val reader = DomProcessGraphReader()
    private val t0 = Instant.parse("2026-11-06T08:00:00Z")

    private fun xml(
        migration: String,
        version: Int,
    ): String {
        val sql = checkNotNull(javaClass.getResourceAsStream("/db/migration/$migration")).readBytes().toString(Charsets.UTF_8)
        return Regex("'Process_CheckIn', $version, \\\$bpmn\\\$(.*?)\\\$bpmn\\\$", RegexOption.DOT_MATCHES_ALL).find(sql)!!.groupValues[1]
    }

    private val v1 get() = reader.read("Process_CheckIn", 1, xml("V0_1_3__allow_guest_qr_ready_notifications.sql", 1))
    private val v2 get() = reader.read("Process_CheckIn", 2, xml("V0_1_32__pms_navigation_run_interruptions.sql", 2))

    /** One case walking the graph, as the recorder would store its events. */
    private inner class Case(
        val graph: ProcessGraph = v2,
    ) {
        val events = mutableListOf<ProcessEvent>()
        private var ids = 0
        private var clock = 0L

        private fun newId() = "i${++ids}"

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
                        it.occurredAt!!,
                        it.actorId,
                        it.attributes,
                        it.occurredAt!!,
                    )
            }
        }

        init {
            record(listOf(ProcessEventDraft("StartEvent_GuestArrives", newId(), COMPLETE, emptyList(), null, emptyMap(), t0)))
        }

        fun step(
            element: String,
            lifecycle: ProcessLifecycle,
            next: String? = null,
            origin: ProcessStepOrigin = ProcessStepOrigin.CLIENT,
        ): List<ProcessEventDraft> {
            val drafts =
                ProcessTokenWalker(graph, events.toList(), ::newId)
                    .apply(ProcessStep(element, lifecycle, next), origin, "staff", t0.plusSeconds(++clock * 10))
            record(drafts)
            return drafts
        }

        /** The booking's commit, step by step as the check-in records it, about guests who declared or whom the desk typed in. */
        fun commit(declared: Boolean): List<List<ProcessEventDraft>> {
            val at = t0.plusSeconds(++clock * 10)
            val facts =
                CheckInFacts(
                    "booking",
                    "room-1",
                    "r101",
                    "stay-1",
                    "DIRECT",
                    "staff",
                    at,
                    if (declared) listOf(CheckInDeclaration(t0, null, null, 1)) else emptyList(),
                    false,
                    true,
                    1,
                    0,
                    0,
                    at.plusSeconds(3_600),
                    if (declared) listOf("group-1") else emptyList(),
                )
            return CheckInCase.commitSteps(facts).map { step ->
                ProcessTokenWalker(graph, events.toList(), ::newId)
                    .apply(step, ProcessStepOrigin.SERVER, "staff", at)
                    .also { record(it) }
            }
        }

        /** The person starts and completes one human activity. */
        fun work(
            element: String,
            next: String? = null,
        ) {
            step(element, START)
            step(element, COMPLETE, next)
        }

        /** StayFlow starts and completes one machine activity. */
        fun machine(
            element: String,
            next: String? = null,
        ) {
            step(element, START, origin = ProcessStepOrigin.SERVER)
            step(element, COMPLETE, next, ProcessStepOrigin.SERVER)
        }

        /** The receptionist types the guest in at the desk and reaches the room step. */
        fun toCheckRoom() {
            work("Task_ClassifyGuestFlow", "Task_CheckRoomAndSelect")
        }

        /** Typed at the desk, the people are entered and assigned on the step after the room choice. */
        fun toApprove() {
            toCheckRoom()
            work("Task_CheckRoomAndSelect", "Task_InputAndAssignGuests")
            work("Task_InputAndAssignGuests")
        }

        /** The guest declared on the PWA: the receptionist enters the code and the guest's milestones are passed. */
        fun toScan() {
            work("Task_ClassifyGuestFlow", "Task_ScanOrEnterCheckInQR")
        }

        /** The code is opened, matched and the room is chosen: the guests are already in the declaration. */
        fun toDeclaredCheckRoom() {
            toScan()
            work("Task_ScanOrEnterCheckInQR", "Task_MatchGuestInfo")
            work("Task_MatchGuestInfo", "Task_CheckRoomAndSelect")
        }

        fun toDeclaredApprove() {
            toDeclaredCheckRoom()
            work("Task_CheckRoomAndSelect", "Task_AssignGuestsToRoom")
            work("Task_AssignGuestsToRoom")
        }

        fun elements() = events.map { "${it.elementId}:${it.lifecycle}" }

        val closed get() = events.last().let { it.elementId == "EndEvent_GuestGrantedAccess" && it.lifecycle == COMPLETE }
    }

    private fun conflict(block: () -> Unit) {
        val failure = assertThrows(AnalyticFailure::class.java) { block() }
        assertEquals(AnalyticFailureKind.CONFLICT, failure.kind, failure.message)
    }

    @Test
    fun `version 2 keeps every element and flow id of version 1 except the declaration tasks and the desk entry it replaces`() {
        val old = v1
        val new = v2
        val replaced =
            setOf(
                "Task_GuestAccessPWA",
                "Task_GuestDeclareInfo",
                "Gateway_AddGuestMerge",
                "Gateway_AddGuest",
                "Task_AddGuestToGroup",
                "Task_CreateCheckInQR_Guest",
                "Task_PresentCheckInQR",
                "Task_ReceptionistInputInfo",
            )
        assertEquals(
            replaced,
            old.nodes
                .map { it.id }
                .filter { new.node(it) == null }
                .toSet(),
        )
        assertEquals(
            old.flows
                .filter { it.sourceRef in replaced || it.targetRef in replaced }
                .map { it.id }
                .toSet(),
            old.flows
                .map { it.id }
                .filter { id -> new.flows.none { it.id == id } }
                .toSet(),
        )
        old.nodes.filter { it.kind.activity && it.id !in replaced }.forEach {
            assertEquals(it.lane, new.node(it.id)?.lane, it.id)
            assertEquals(it.kind, new.node(it.id)?.kind, it.id)
        }
        // The new ids never reuse a version 1 id, so a v1 id means the same thing in both versions.
        assertEquals(emptyList<String>(), new.nodes.filter { old.node(it.id) != null && old.node(it.id)!!.kind != it.kind }.map { it.id })
    }

    @Test
    fun `the guest's declaration is a chain of milestones that take no time at the desk`() {
        val graph = v2
        val chain =
            listOf(
                "Event_GuestAccessedPWA",
                "Event_GuestDeclared",
                "Event_GuestsAdded",
                "Event_GuestCreatedQR",
                "Event_GuestPresentedQR",
            )
        chain.forEach {
            val node = graph.node(it)!!
            assertEquals(ProcessNodeKind.INTERMEDIATE_THROW_EVENT, node.kind, it)
            assertEquals("Lane_Guest", node.lane, it)
            assertTrue(node.kind.decision, it)
        }
        // One line from the "yes" of the self-declare decision to the scan, and nothing else in the guest lane to do.
        assertEquals(
            chain,
            generateSequence(
                graph.outgoing("Gateway_GuestSelfDeclare").first { it.id == "Flow_SelfDeclare_Yes_To_GuestAccessedPWA" }.targetRef,
            ) { id ->
                graph
                    .outgoing(id)
                    .singleOrNull()
                    ?.targetRef
                    ?.takeIf { it in chain }
            }.toList(),
        )
        assertEquals("Gateway_ScanMerge", graph.outgoing("Event_GuestPresentedQR").single().targetRef)
        assertEquals(
            listOf(ProcessNodeKind.END_EVENT, ProcessNodeKind.INTERMEDIATE_THROW_EVENT, ProcessNodeKind.START_EVENT),
            graph.nodes
                .filter { it.lane == "Lane_Guest" }
                .map { it.kind }
                .distinct()
                .sortedBy { it.name },
        )
    }

    @Test
    fun `version 2 adds the back events, the merges and the group decision`() {
        val graph = v2
        val back =
            mapOf(
                "Event_BackFromScan" to "Task_ScanOrEnterCheckInQR",
                "Event_BackFromMatch" to "Task_MatchGuestInfo",
                "Event_BackFromEdit" to "Task_EditGuestInfo",
                "Event_BackFromAssign" to "Task_AssignGuestsToRoom",
                "Event_BackFromInputAndAssign" to "Task_InputAndAssignGuests",
                "Event_BackFromApprove" to "Task_ApproveCheckIn",
            )
        back.forEach { (event, task) ->
            val node = graph.node(event)!!
            assertEquals(ProcessNodeKind.BOUNDARY_EVENT, node.kind, event)
            assertEquals(task, node.attachedToRef, event)
            assertTrue(node.cancelActivity, event)
            assertEquals("Lane_Receptionist", node.lane, event)
            assertEquals(listOf(event), graph.interruptingBoundaries(task).map { it.id })
        }
        assertEquals(6, graph.nodes.count { it.kind == ProcessNodeKind.BOUNDARY_EVENT })
        assertEquals(
            listOf("Flow_MoreRooms_Yes_To_CheckRoomMerge", "Flow_MoreRooms_No_To_EndAccess"),
            graph.outgoing("Gateway_MoreRooms").map { it.id },
        )
        assertEquals(1, graph.nodes.count { it.kind == ProcessNodeKind.END_EVENT })
    }

    @Test
    fun `the desk entry is one step after the room choice and the declaration steps stay on the code branch`() {
        val graph = v2
        val manual = graph.node("Task_InputAndAssignGuests")!!
        assertEquals(ProcessNodeKind.USER_TASK, manual.kind)
        assertEquals("Lane_Receptionist", manual.lane)
        // Not declared: the room choice, then the entry and assignment, then the approval.
        assertEquals(
            "Gateway_CheckRoomMerge",
            graph
                .outgoing("Gateway_GuestSelfDeclare")
                .single {
                    it.id ==
                        "Flow_SelfDeclare_No_To_CheckRoomMerge"
                }.targetRef,
        )
        assertEquals("Gateway_GuestDeclared", graph.node("Gateway_GuestDeclared")?.id)
        assertEquals(
            "Gateway_InputAssignMerge",
            graph
                .outgoing("Gateway_GuestDeclared")
                .single {
                    it.id ==
                        "Flow_Declared_No_To_InputAssignMerge"
                }.targetRef,
        )
        assertEquals(
            "Gateway_AssignMerge",
            graph
                .outgoing("Gateway_GuestDeclared")
                .single {
                    it.id == "Flow_Declared_Yes_To_AssignMerge"
                }.targetRef,
        )
        assertEquals("Gateway_ApproveMerge", graph.outgoing("Task_InputAndAssignGuests").single().targetRef)
        assertEquals("Gateway_ApproveMerge", graph.outgoing("Task_AssignGuestsToRoom").single().targetRef)
        assertEquals(
            setOf("Gateway_AssignMerge", "Gateway_InputAssignMerge", "Gateway_CheckRoomMerge"),
            graph.outgoing("Gateway_BackTarget").map { it.targetRef }.toSet(),
        )
    }

    @Test
    fun `every flow joins two nodes and every activity has the diagram shape the canvas draws`() {
        val definition = xml("V0_1_32__pms_navigation_run_interruptions.sql", 2)
        val graph = v2
        graph.nodes.forEach { assertTrue(definition.contains("""bpmnElement="${it.id}""""), "${it.id} has a DI shape") }
        graph.flows.forEach { assertTrue(definition.contains("""bpmnElement="${it.id}""""), "${it.id} has a DI edge") }
    }

    @Test
    fun `the code path passes the declaration milestones instantly and walks to the access QR`() {
        val case = Case()
        val classified = case.step("Task_ClassifyGuestFlow", START)
        assertEquals(
            listOf("Gateway_ClassifyMerge:COMPLETE", "Task_ClassifyGuestFlow:SCHEDULE", "Task_ClassifyGuestFlow:START"),
            classified.map {
                "${it.elementId}:${it.lifecycle}"
            },
        )
        val done = case.step("Task_ClassifyGuestFlow", COMPLETE, "Task_ScanOrEnterCheckInQR")
        assertEquals(
            listOf(
                "Task_ClassifyGuestFlow:COMPLETE",
                "Gateway_GuestSelfDeclare:COMPLETE",
                "Event_GuestAccessedPWA:COMPLETE",
                "Event_GuestDeclared:COMPLETE",
                "Event_GuestsAdded:COMPLETE",
                "Event_GuestCreatedQR:COMPLETE",
                "Event_GuestPresentedQR:COMPLETE",
                "Gateway_ScanMerge:COMPLETE",
                "Task_ScanOrEnterCheckInQR:SCHEDULE",
            ),
            done.map { "${it.elementId}:${it.lifecycle}" },
        )
        // The guest did them at home: at the desk they all happen in the instant the classification ends.
        assertEquals(1, done.map { it.occurredAt }.toSet().size)
        assertEquals(
            "Flow_SelfDeclare_Yes_To_GuestAccessedPWA",
            done.single { it.elementId == "Event_GuestAccessedPWA" }.incomingFlowIds.single(),
        )
        case.work("Task_ScanOrEnterCheckInQR", "Task_MatchGuestInfo")
        case.work("Task_MatchGuestInfo", "Task_CheckRoomAndSelect")
        // The room step completes without naming the next step: the decision after it waits for the step that follows.
        case.step("Task_CheckRoomAndSelect", START)
        val chosen = case.step("Task_CheckRoomAndSelect", COMPLETE)
        assertEquals(listOf("Task_CheckRoomAndSelect:COMPLETE"), chosen.map { "${it.elementId}:${it.lifecycle}" })
        val assigned = case.step("Task_AssignGuestsToRoom", START)
        assertEquals(
            listOf(
                "Gateway_GuestDeclared:COMPLETE",
                "Gateway_AssignMerge:COMPLETE",
                "Task_AssignGuestsToRoom:SCHEDULE",
                "Task_AssignGuestsToRoom:START",
            ),
            assigned.map { "${it.elementId}:${it.lifecycle}" },
        )
        assertEquals(
            listOf("Flow_Declared_Yes_To_AssignMerge"),
            assigned.single { it.elementId == "Gateway_AssignMerge" }.incomingFlowIds,
        )
    }

    @Test
    fun `the main path walks from the arrival to the access QR and ends`() {
        val case = Case()
        case.toDeclaredApprove()
        case.work("Task_ApproveCheckIn")
        case.machine("Task_ActivateInHouseAndCreateAccess")
        case.work("Task_IssueAccessQR", "EndEvent_GuestGrantedAccess")
        assertTrue(case.closed)
        val elements = case.elements()
        listOf(
            "Gateway_MoreRooms:COMPLETE",
            "Gateway_ClassifyMerge:COMPLETE",
            "Gateway_CheckRoomMerge:COMPLETE",
            "Gateway_GuestDeclared:COMPLETE",
            "Gateway_AssignMerge:COMPLETE",
            "Gateway_ApproveMerge:COMPLETE",
        ).forEach { assertTrue(it in elements, it) }
        assertEquals(
            listOf("Flow_Declared_Yes_To_AssignMerge"),
            case.events.last { it.elementId == "Gateway_AssignMerge" }.incomingFlowIds,
        )
        assertEquals(
            listOf("Flow_IssueAccessQR_To_EndAccess"),
            case.events.last { it.elementId == "Gateway_MoreRooms" }.incomingFlowIds,
        )
        assertEquals(listOf("Flow_MoreRooms_No_To_EndAccess"), case.events.last().incomingFlowIds)
    }

    @Test
    fun `the desk entry path skips the code, the match and the correction and enters the guests after the room choice`() {
        val case = Case()
        val classified =
            case
                .step(
                    "Task_ClassifyGuestFlow",
                    START,
                ).let { case.step("Task_ClassifyGuestFlow", COMPLETE, "Task_CheckRoomAndSelect") }
        assertEquals(
            listOf(
                "Task_ClassifyGuestFlow:COMPLETE",
                "Gateway_GuestSelfDeclare:COMPLETE",
                "Gateway_CheckRoomMerge:COMPLETE",
                "Task_CheckRoomAndSelect:SCHEDULE",
            ),
            classified.map { "${it.elementId}:${it.lifecycle}" },
        )
        assertEquals(
            listOf("Flow_SelfDeclare_No_To_CheckRoomMerge"),
            classified.single { it.elementId == "Gateway_CheckRoomMerge" }.incomingFlowIds,
        )
        case.step("Task_CheckRoomAndSelect", START)
        val chosen = case.step("Task_CheckRoomAndSelect", COMPLETE, "Task_InputAndAssignGuests")
        assertEquals(
            listOf(
                "Task_CheckRoomAndSelect:COMPLETE",
                "Gateway_GuestDeclared:COMPLETE",
                "Gateway_InputAssignMerge:COMPLETE",
                "Task_InputAndAssignGuests:SCHEDULE",
            ),
            chosen.map { "${it.elementId}:${it.lifecycle}" },
        )
        assertEquals(
            listOf("Flow_Declared_No_To_InputAssignMerge"),
            chosen.single { it.elementId == "Gateway_InputAssignMerge" }.incomingFlowIds,
        )
        case.step("Task_InputAndAssignGuests", START)
        val entered = case.step("Task_InputAndAssignGuests", COMPLETE)
        assertEquals(
            listOf("Task_InputAndAssignGuests:COMPLETE", "Gateway_ApproveMerge:COMPLETE", "Task_ApproveCheckIn:SCHEDULE"),
            entered.map { "${it.elementId}:${it.lifecycle}" },
        )
        assertEquals(
            emptyList<String>(),
            case.elements().filter {
                it.startsWith("Task_MatchGuestInfo") || it.startsWith("Task_EditGuestInfo") ||
                    it.startsWith("Event_Guest") ||
                    it.startsWith("Task_ScanOrEnter")
            },
        )
        // Match and the code entry are for a guest who declared; the desk entry is refused them.
        conflict { Case().apply { toCheckRoom() }.step("Task_MatchGuestInfo", START) }
        conflict { Case().apply { toCheckRoom() }.step("Task_AssignGuestsToRoom", START) }
        case.work("Task_ApproveCheckIn")
        case.machine("Task_ActivateInHouseAndCreateAccess")
        case.work("Task_IssueAccessQR", "EndEvent_GuestGrantedAccess")
        assertTrue(case.closed)
    }

    @Test
    fun `the check-in after Approve is the one the booking commit records`() {
        val case = Case()
        case.toApprove()
        case.step("Task_ApproveCheckIn", START)
        case.step("Task_ApproveCheckIn", COMPLETE)
        val activate = case.step("Task_ActivateInHouseAndCreateAccess", START, origin = ProcessStepOrigin.SERVER)
        assertEquals(listOf("Task_ActivateInHouseAndCreateAccess:START"), activate.map { "${it.elementId}:${it.lifecycle}" })
        val done = case.step("Task_ActivateInHouseAndCreateAccess", COMPLETE, origin = ProcessStepOrigin.SERVER)
        assertEquals(
            listOf("Task_ActivateInHouseAndCreateAccess:COMPLETE", "Task_IssueAccessQR:SCHEDULE"),
            done.map { "${it.elementId}:${it.lifecycle}" },
        )
        case.step("Task_IssueAccessQR", START)
        assertTrue(!case.closed)
    }

    private fun shape(drafts: List<ProcessEventDraft>) = drafts.map { "${it.elementId}:${it.lifecycle}${it.incomingFlowIds}" }

    @Test
    fun `a commit while the assignment still runs completes it and the approval it proves`() {
        val case = Case()
        case.toDeclaredCheckRoom()
        case.step("Task_CheckRoomAndSelect", START)
        case.step("Task_CheckRoomAndSelect", COMPLETE, "Task_AssignGuestsToRoom")
        case.step("Task_AssignGuestsToRoom", START)
        val commit = case.commit(declared = true)
        val approval = commit.first()
        assertEquals(
            listOf(
                "Task_AssignGuestsToRoom:COMPLETE[]",
                "Gateway_ApproveMerge:COMPLETE[Flow_AssignGuests_To_Approve]",
                "Task_ApproveCheckIn:SCHEDULE[Flow_ApproveMerge_To_Approve]",
                "Task_ApproveCheckIn:START[]",
                "Task_ApproveCheckIn:COMPLETE[]",
            ),
            shape(approval),
        )
        assertEquals(1, approval.map { it.occurredAt }.distinct().size)
        // The commit goes on as it always did, and a late screen step for the assignment finds it passed.
        assertEquals(listOf("Task_ActivateInHouseAndCreateAccess:START[Flow_Approve_To_Activate]"), shape(commit[1]))
        conflict { case.step("Task_AssignGuestsToRoom", COMPLETE) }
    }

    @Test
    fun `a commit while the room choice only waits goes the way the guests came, declared or typed`() {
        val declared = Case()
        declared.toDeclaredCheckRoom()
        assertEquals(
            listOf(
                "Task_CheckRoomAndSelect:START[]",
                "Task_CheckRoomAndSelect:COMPLETE[]",
                "Gateway_GuestDeclared:COMPLETE[Flow_CheckRoom_To_AssignGuests]",
                "Gateway_AssignMerge:COMPLETE[Flow_Declared_Yes_To_AssignMerge]",
                "Task_AssignGuestsToRoom:SCHEDULE[Flow_AssignMerge_To_AssignGuests]",
                "Task_AssignGuestsToRoom:START[]",
                "Task_AssignGuestsToRoom:COMPLETE[]",
                "Gateway_ApproveMerge:COMPLETE[Flow_AssignGuests_To_Approve]",
                "Task_ApproveCheckIn:SCHEDULE[Flow_ApproveMerge_To_Approve]",
                "Task_ApproveCheckIn:START[]",
                "Task_ApproveCheckIn:COMPLETE[]",
            ),
            shape(declared.commit(declared = true).first()),
        )
        val typed = Case()
        typed.toCheckRoom()
        assertEquals(
            listOf(
                "Task_CheckRoomAndSelect:START[]",
                "Task_CheckRoomAndSelect:COMPLETE[]",
                "Gateway_GuestDeclared:COMPLETE[Flow_CheckRoom_To_AssignGuests]",
                "Gateway_InputAssignMerge:COMPLETE[Flow_Declared_No_To_InputAssignMerge]",
                "Task_InputAndAssignGuests:SCHEDULE[Flow_InputAssignMerge_To_InputAndAssign]",
                "Task_InputAndAssignGuests:START[]",
                "Task_InputAndAssignGuests:COMPLETE[]",
                "Gateway_ApproveMerge:COMPLETE[Flow_InputAndAssign_To_ApproveMerge]",
                "Task_ApproveCheckIn:SCHEDULE[Flow_ApproveMerge_To_Approve]",
                "Task_ApproveCheckIn:START[]",
                "Task_ApproveCheckIn:COMPLETE[]",
            ),
            shape(typed.commit(declared = false).first()),
        )
    }

    @Test
    fun `a commit that cannot say which way the guests came is refused and records nothing`() {
        val case = Case()
        case.toDeclaredCheckRoom()
        val recorded = case.events.size
        val approval = ProcessStep("Task_ApproveCheckIn", COMPLETE)

        fun commit(step: ProcessStep) =
            ProcessTokenWalker(case.graph, case.events.toList(), {
                "x"
            }).apply(step, ProcessStepOrigin.SERVER, "staff", t0.plusSeconds(99))
        conflict { commit(approval) }
        // A way through a step that is not on the way is no way either.
        conflict { commit(approval.copy(via = "Task_ClassifyGuestFlow")) }
        assertEquals(recorded, case.events.size)
    }

    @Test
    fun `a group walks the room steps again for the next arrival and then ends`() {
        val case = Case()
        case.toApprove()
        case.work("Task_ApproveCheckIn")
        case.machine("Task_ActivateInHouseAndCreateAccess")
        case.step("Task_IssueAccessQR", START)
        val more = case.step("Task_IssueAccessQR", COMPLETE, "Task_CheckRoomAndSelect")
        assertEquals(
            listOf(
                "Task_IssueAccessQR:COMPLETE",
                "Gateway_MoreRooms:COMPLETE",
                "Gateway_CheckRoomMerge:COMPLETE",
                "Task_CheckRoomAndSelect:SCHEDULE",
            ),
            more.map { "${it.elementId}:${it.lifecycle}" },
        )
        assertEquals(
            listOf("Flow_MoreRooms_Yes_To_CheckRoomMerge"),
            more.single { it.elementId == "Gateway_CheckRoomMerge" }.incomingFlowIds,
        )
        assertTrue(!case.closed)
        case.work("Task_CheckRoomAndSelect", "Task_InputAndAssignGuests")
        case.work("Task_InputAndAssignGuests")
        case.work("Task_ApproveCheckIn")
        case.machine("Task_ActivateInHouseAndCreateAccess")
        case.work("Task_IssueAccessQR", "EndEvent_GuestGrantedAccess")
        assertTrue(case.closed)
    }

    private fun backFrom(
        activity: String,
        boundary: String,
        next: String,
        prepare: Case.() -> Unit,
        expected: List<String>,
    ) {
        val case = Case()
        case.prepare()
        case.step(activity, START)
        val drafts = case.step(activity, ATE_ABORT, next)
        assertEquals(expected, drafts.map { "${it.elementId}:${it.lifecycle}" }, boundary)
        assertTrue(drafts.any { it.elementId == boundary }, boundary)
        // The token is at the earlier step again and the case is not closed.
        assertEquals(next, drafts.last().elementId)
        assertEquals(SCHEDULE, drafts.last().lifecycle)
        case.step(next, START)
    }

    @Test
    fun `Quay lai from the room assignment goes back to the room choice`() {
        backFrom(
            "Task_AssignGuestsToRoom",
            "Event_BackFromAssign",
            "Task_CheckRoomAndSelect",
            {
                toDeclaredCheckRoom()
                work("Task_CheckRoomAndSelect", "Task_AssignGuestsToRoom")
            },
            listOf(
                "Task_AssignGuestsToRoom:ATE_ABORT",
                "Event_BackFromAssign:COMPLETE",
                "Gateway_CheckRoomMerge:COMPLETE",
                "Task_CheckRoomAndSelect:SCHEDULE",
            ),
        )
    }

    @Test
    fun `Quay lai from the desk entry goes back to the room choice`() {
        backFrom(
            "Task_InputAndAssignGuests",
            "Event_BackFromInputAndAssign",
            "Task_CheckRoomAndSelect",
            {
                toCheckRoom()
                work("Task_CheckRoomAndSelect", "Task_InputAndAssignGuests")
            },
            listOf(
                "Task_InputAndAssignGuests:ATE_ABORT",
                "Event_BackFromInputAndAssign:COMPLETE",
                "Gateway_CheckRoomMerge:COMPLETE",
                "Task_CheckRoomAndSelect:SCHEDULE",
            ),
        )
    }

    @Test
    fun `Quay lai from the guest matching goes back to the code entry`() {
        backFrom(
            "Task_MatchGuestInfo",
            "Event_BackFromMatch",
            "Task_ScanOrEnterCheckInQR",
            {
                toScan()
                work("Task_ScanOrEnterCheckInQR", "Task_MatchGuestInfo")
            },
            listOf(
                "Task_MatchGuestInfo:ATE_ABORT",
                "Event_BackFromMatch:COMPLETE",
                "Gateway_ScanMerge:COMPLETE",
                "Task_ScanOrEnterCheckInQR:SCHEDULE",
            ),
        )
    }

    @Test
    fun `Quay lai from the code entry goes back to the classification`() {
        backFrom(
            "Task_ScanOrEnterCheckInQR",
            "Event_BackFromScan",
            "Task_ClassifyGuestFlow",
            { toScan() },
            listOf(
                "Task_ScanOrEnterCheckInQR:ATE_ABORT",
                "Event_BackFromScan:COMPLETE",
                "Gateway_ClassifyMerge:COMPLETE",
                "Task_ClassifyGuestFlow:SCHEDULE",
            ),
        )
    }

    @Test
    fun `Quay lai from the correction goes back to the code entry`() {
        backFrom(
            "Task_EditGuestInfo",
            "Event_BackFromEdit",
            "Task_ScanOrEnterCheckInQR",
            {
                toScan()
                work("Task_ScanOrEnterCheckInQR", "Task_MatchGuestInfo")
                work("Task_MatchGuestInfo", "Task_EditGuestInfo")
            },
            listOf(
                "Task_EditGuestInfo:ATE_ABORT",
                "Event_BackFromEdit:COMPLETE",
                "Gateway_ScanMerge:COMPLETE",
                "Task_ScanOrEnterCheckInQR:SCHEDULE",
            ),
        )
    }

    @Test
    fun `Quay lai from the approval asks which step to go back to`() {
        val toDeclared: Case.() -> Unit = { toDeclaredApprove() }
        val toTyped: Case.() -> Unit = { toApprove() }

        fun approvalBack(
            next: String,
            via: String,
        ) = listOf(
            "Task_ApproveCheckIn:ATE_ABORT",
            "Event_BackFromApprove:COMPLETE",
            "Gateway_BackTarget:COMPLETE",
            "$via:COMPLETE",
            "$next:SCHEDULE",
        )
        backFrom(
            "Task_ApproveCheckIn",
            "Event_BackFromApprove",
            "Task_AssignGuestsToRoom",
            toDeclared,
            approvalBack("Task_AssignGuestsToRoom", "Gateway_AssignMerge"),
        )
        backFrom(
            "Task_ApproveCheckIn",
            "Event_BackFromApprove",
            "Task_InputAndAssignGuests",
            toTyped,
            approvalBack("Task_InputAndAssignGuests", "Gateway_InputAssignMerge"),
        )
        backFrom(
            "Task_ApproveCheckIn",
            "Event_BackFromApprove",
            "Task_CheckRoomAndSelect",
            toTyped,
            approvalBack("Task_CheckRoomAndSelect", "Gateway_CheckRoomMerge"),
        )
        val case = Case()
        case.toApprove()
        case.step("Task_ApproveCheckIn", START)
        conflict { case.step("Task_ApproveCheckIn", ATE_ABORT) }
        conflict { case.step("Task_ApproveCheckIn", ATE_ABORT, "Task_ClassifyGuestFlow") }
    }

    @Test
    fun `a step with no Quay lai event cannot be aborted and a step cannot jump over the process`() {
        val case = Case()
        case.toCheckRoom()
        case.step("Task_CheckRoomAndSelect", START)
        conflict { case.step("Task_CheckRoomAndSelect", ATE_ABORT, "Task_ClassifyGuestFlow") }
        conflict { case.step("Task_ApproveCheckIn", START) }
        // The classification has no way back either: it is where every back loop ends.
        val fresh = Case()
        fresh.step("Task_ClassifyGuestFlow", START)
        conflict { fresh.step("Task_ClassifyGuestFlow", ATE_ABORT, "Task_ClassifyGuestFlow") }
    }
}
