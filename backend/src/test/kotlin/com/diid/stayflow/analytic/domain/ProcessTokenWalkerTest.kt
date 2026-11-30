package com.diid.stayflow.analytic.domain

import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessFlow
import com.diid.stayflow.analytic.domain.model.ProcessGraph
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.ATE_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.COMPLETE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.OBSERVE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.PI_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.SCHEDULE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.START
import com.diid.stayflow.analytic.domain.model.ProcessNode
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind.BOUNDARY_EVENT
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind.END_EVENT
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind.EVENT_BASED_GATEWAY
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind.EXCLUSIVE_GATEWAY
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind.INTERMEDIATE_CATCH_EVENT
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind.INTERMEDIATE_THROW_EVENT
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind.PARALLEL_GATEWAY
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind.SERVICE_TASK
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind.START_EVENT
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind.USER_TASK
import com.diid.stayflow.analytic.domain.model.ProcessStep
import com.diid.stayflow.analytic.domain.model.ProcessStepOrigin
import com.diid.stayflow.analytic.domain.model.ProcessStepOrigin.CLIENT
import com.diid.stayflow.analytic.domain.model.ProcessStepOrigin.SERVER
import com.diid.stayflow.analytic.domain.model.ProcessTokenWalker
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant

class ProcessTokenWalkerTest {
    private val t0 = Instant.parse("2026-11-06T08:00:00Z")

    private fun at(seconds: Long) = t0.plusSeconds(seconds)

    private fun node(
        id: String,
        kind: ProcessNodeKind,
        attachedToRef: String? = null,
        cancelActivity: Boolean = true,
        lane: String? = null,
    ) = ProcessNode(id, kind, lane = lane, attachedToRef = attachedToRef, cancelActivity = cancelActivity)

    private fun flow(
        id: String,
        from: String,
        to: String,
    ) = ProcessFlow(id, from, to)

    private fun graph(
        nodes: List<ProcessNode>,
        flows: List<ProcessFlow>,
    ) = ProcessGraph("Process_Test", 1, nodes, flows)

    /** Start - A - B (user steps) - C (machine) - End. */
    private val linear =
        graph(
            listOf(
                node("Start", START_EVENT),
                node("A", USER_TASK),
                node("B", USER_TASK),
                node("C", SERVICE_TASK),
                node("End", END_EVENT),
            ),
            listOf(flow("f0", "Start", "A"), flow("f1", "A", "B"), flow("f2", "B", "C"), flow("f3", "C", "End")),
        )

    /** A decides between B and C by an exclusive gateway. */
    private val choice =
        graph(
            listOf(
                node("Start", START_EVENT),
                node("A", USER_TASK),
                node("X", EXCLUSIVE_GATEWAY),
                node("B", USER_TASK),
                node("C", USER_TASK),
                node("End", END_EVENT),
            ),
            listOf(
                flow("f0", "Start", "A"),
                flow("fa", "A", "X"),
                flow("fb", "X", "B"),
                flow("fc", "X", "C"),
                flow("fe1", "B", "End"),
                flow("fe2", "C", "End"),
            ),
        )

    /** A is interrupted by a boundary event and done again. */
    private val loop =
        graph(
            listOf(
                node("Start", START_EVENT),
                node("A", USER_TASK),
                node("Bd", BOUNDARY_EVENT, attachedToRef = "A"),
                node("End", END_EVENT),
            ),
            listOf(flow("f0", "Start", "A"), flow("fl", "Bd", "A"), flow("fe", "A", "End")),
        )

    private inner class Run(
        val graph: ProcessGraph,
    ) {
        val events = mutableListOf<ProcessEvent>()
        private var ids = 0

        fun newId() = "id-${++ids}"

        fun record(drafts: List<ProcessEventDraft>) {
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

        fun open(): Run {
            record(listOf(ProcessEventDraft("Start", newId(), COMPLETE, emptyList(), null, emptyMap(), t0)))
            return this
        }

        fun step(
            element: String,
            lifecycle: ProcessLifecycle,
            seconds: Long,
            next: String? = null,
            origin: ProcessStepOrigin = CLIENT,
            via: String? = null,
        ): List<ProcessEventDraft> {
            val drafts =
                ProcessTokenWalker(
                    graph,
                    events.toList(),
                    ::newId,
                ).apply(ProcessStep(element, lifecycle, next, via = via), origin, "staff", at(seconds))
            record(drafts)
            return drafts
        }
    }

    private fun run(graph: ProcessGraph) = Run(graph).open()

    private fun shape(drafts: List<ProcessEventDraft>) = drafts.map { "${it.elementId}:${it.lifecycle}${it.incomingFlowIds}" }

    private fun conflict(block: () -> Unit) {
        val failure = assertThrows(AnalyticFailure::class.java) { block() }
        assertEquals(AnalyticFailureKind.CONFLICT, failure.kind, failure.message)
    }

    private fun invalid(block: () -> Unit) {
        val failure = assertThrows(AnalyticFailure::class.java) { block() }
        assertEquals(AnalyticFailureKind.INVALID_INPUT, failure.kind, failure.message)
    }

    @Test
    fun `schedule carries the incoming flow and every draft has an explicit time`() {
        val drafts = run(linear).step("A", SCHEDULE, 5)
        assertEquals(listOf("A:SCHEDULE[f0]"), shape(drafts))
        assertEquals(listOf(at(5)), drafts.map { it.occurredAt })
        assertEquals("staff", drafts.single().actorId)
    }

    @Test
    fun `start after schedule of the same instance carries no incoming flow`() {
        val run = run(linear)
        val scheduled = run.step("A", SCHEDULE, 5).single()
        val started = run.step("A", START, 9).single()
        assertEquals("A:START[]", shape(listOf(started)).single())
        assertEquals(scheduled.elementInstanceId, started.elementInstanceId)
        assertEquals(at(9), started.occurredAt)
    }

    @Test
    fun `start without a schedule records the schedule first at the pass time`() {
        val run = run(choice)
        run.step("A", START, 2)
        run.step("A", COMPLETE, 4)
        val drafts = run.step("B", START, 10)
        assertEquals(listOf("X:COMPLETE[fa]", "B:SCHEDULE[fb]", "B:START[]"), shape(drafts))
        assertEquals(listOf(at(4), at(4), at(10)), drafts.map { it.occurredAt })
        assertEquals(drafts[1].elementInstanceId, drafts[2].elementInstanceId)
    }

    @Test
    fun `pass time never goes before the latest recorded fact nor after the step`() {
        val run = run(choice)
        run.step("A", START, 2)
        run.step("A", COMPLETE, 4)
        run.record(listOf(ProcessEventDraft("A", "other", OBSERVE, emptyList(), null, mapOf("observation_name" to "note"), at(7))))
        val drafts = run.step("C", SCHEDULE, 8)
        assertEquals(listOf(at(7), at(8)), drafts.map { it.occurredAt })
        val early = run(choice)
        early.step("A", START, 2)
        early.step("A", COMPLETE, 6)
        assertEquals(listOf(at(6), at(6)), early.step("B", SCHEDULE, 6).map { it.occurredAt })
    }

    @Test
    fun `complete goes on to the only way the process leaves`() {
        val run = run(linear)
        run.step("A", START, 1)
        val drafts = run.step("A", COMPLETE, 3)
        assertEquals(listOf("A:COMPLETE[]", "B:SCHEDULE[f1]"), shape(drafts))
        assertEquals(setOf(at(3)), drafts.map { it.occurredAt }.toSet())
    }

    @Test
    fun `complete leaves a machine activity to the start of the server`() {
        val run = run(linear)
        run.step("A", START, 1)
        run.step("A", COMPLETE, 2)
        run.step("B", START, 3)
        assertEquals(listOf("B:COMPLETE[]"), shape(run.step("B", COMPLETE, 4)))
        conflict { run.step("C", START, 5) }
        assertEquals(listOf("C:START[f2]"), shape(run.step("C", START, 5, origin = SERVER)))
        assertEquals(listOf("C:COMPLETE[]", "End:COMPLETE[f3]"), shape(run.step("C", COMPLETE, 6, origin = SERVER)))
        conflict { run.step("A", SCHEDULE, 7) }
    }

    @Test
    fun `a machine step is refused to a client and a gateway or unknown element to everyone`() {
        val run = run(linear)
        conflict { run.step("C", SCHEDULE, 1) }
        conflict { run.step("End", COMPLETE, 1, origin = SERVER) }
        conflict { run.step("Nope", SCHEDULE, 1) }
        conflict { run.step("Nope", SCHEDULE, 1, origin = SERVER) }
        assertEquals(1, run.events.size)
    }

    @Test
    fun `a lifecycle that is no step and a next on a start are invalid input`() {
        val run = run(linear)
        invalid { run.step("A", OBSERVE, 1) }
        invalid { run.step("A", PI_ABORT, 1) }
        invalid { run.step("A", START, 1, next = "B") }
        invalid { run.step("A", SCHEDULE, 1, next = "B") }
    }

    @Test
    fun `an activity that does not follow the last completed node is a conflict`() {
        val run = run(linear)
        conflict { run.step("B", SCHEDULE, 1) }
        conflict { run.step("C", START, 1, origin = SERVER) }
        run.step("A", SCHEDULE, 2)
        conflict { run.step("A", SCHEDULE, 3) }
        conflict { run.step("B", SCHEDULE, 3) }
        conflict { run.step("A", COMPLETE, 3) }
        run.step("A", START, 4)
        conflict { run.step("A", START, 5) }
        conflict { run.step("B", START, 5) }
    }

    @Test
    fun `complete or abort of an activity without a token is a conflict`() {
        val run = run(loop)
        conflict { run.step("A", COMPLETE, 1) }
        conflict { run.step("A", ATE_ABORT, 1) }
        run.step("A", SCHEDULE, 2)
        conflict { run.step("A", ATE_ABORT, 3) }
    }

    @Test
    fun `an exclusive choice stays open until next names a way`() {
        val run = run(choice)
        run.step("A", START, 1)
        assertEquals(listOf("A:COMPLETE[]"), shape(run.step("A", COMPLETE, 2)))
        assertEquals(listOf("X:COMPLETE[fa]", "C:SCHEDULE[fc]"), shape(run.step("C", SCHEDULE, 3)))
    }

    @Test
    fun `complete with next passes the gateway to the named activity`() {
        val run = run(choice)
        run.step("A", START, 1)
        val drafts = run.step("A", COMPLETE, 2, next = "B")
        assertEquals(listOf("A:COMPLETE[]", "X:COMPLETE[fa]", "B:SCHEDULE[fb]"), shape(drafts))
        assertEquals(setOf(at(2)), drafts.map { it.occurredAt }.toSet())
    }

    @Test
    fun `next that is not reachable or not an activity is a conflict and records nothing`() {
        val run = run(choice)
        run.step("A", START, 1)
        val before = run.events.size
        conflict { run.step("A", COMPLETE, 2, next = "End") }
        conflict { run.step("A", COMPLETE, 2, next = "X") }
        conflict { run.step("A", COMPLETE, 2, next = "Nope") }
        conflict { run.step("A", COMPLETE, 2, next = "A") }
        assertEquals(before, run.events.size)
    }

    @Test
    fun `several routes to the same target are a conflict`() {
        val diamond =
            graph(
                listOf(
                    node("Start", START_EVENT),
                    node("A", USER_TASK),
                    node("X", EXCLUSIVE_GATEWAY),
                    node("Y", EXCLUSIVE_GATEWAY),
                    node("Z", EXCLUSIVE_GATEWAY),
                    node("B", USER_TASK),
                ),
                listOf(
                    flow("f0", "Start", "A"),
                    flow("fa", "A", "X"),
                    flow("fy", "X", "Y"),
                    flow("fz", "X", "Z"),
                    flow("fby", "Y", "B"),
                    flow("fbz", "Z", "B"),
                ),
            )
        val run = run(diamond)
        run.step("A", START, 1)
        conflict { run.step("A", COMPLETE, 2, next = "B") }
        run.step("A", COMPLETE, 2)
        conflict { run.step("B", SCHEDULE, 3) }
    }

    @Test
    fun `two flows between the same nodes are two routes`() {
        val twin =
            graph(
                listOf(node("Start", START_EVENT), node("A", USER_TASK), node("B", USER_TASK)),
                listOf(flow("f0", "Start", "A"), flow("f1", "A", "B"), flow("f2", "A", "B")),
            )
        val run = run(twin)
        run.step("A", START, 1)
        conflict { run.step("A", COMPLETE, 2, next = "B") }
        assertEquals(listOf("A:COMPLETE[]"), shape(run.step("A", COMPLETE, 2)))
    }

    @Test
    fun `a retry loop through a gateway schedules a new instance of the same activity`() {
        val retry =
            graph(
                listOf(
                    node("Start", START_EVENT),
                    node("A", USER_TASK),
                    node("X", EXCLUSIVE_GATEWAY),
                    node("B", USER_TASK),
                ),
                listOf(flow("f0", "Start", "A"), flow("fa", "A", "X"), flow("fr", "X", "A"), flow("fb", "X", "B")),
            )
        val run = run(retry)
        val first = run.step("A", START, 1).first()
        val drafts = run.step("A", COMPLETE, 2, next = "A")
        assertEquals(listOf("A:COMPLETE[]", "X:COMPLETE[fa]", "A:SCHEDULE[fr]"), shape(drafts))
        assertNotEquals(first.elementInstanceId, drafts[2].elementInstanceId)
        assertEquals(first.elementInstanceId, drafts[0].elementInstanceId)
    }

    @Test
    fun `a boundary event ends the activity and goes back to it with a new instance`() {
        val run = run(loop)
        val started = run.step("A", START, 1)
        val drafts = run.step("A", ATE_ABORT, 5)
        assertEquals(listOf("A:ATE_ABORT[]", "Bd:COMPLETE[]", "A:SCHEDULE[fl]"), shape(drafts))
        assertEquals(setOf(at(5)), drafts.map { it.occurredAt }.toSet())
        assertEquals(started.last().elementInstanceId, drafts[0].elementInstanceId)
        assertNotEquals(drafts[0].elementInstanceId, drafts[2].elementInstanceId)
        assertNotEquals(drafts[1].elementInstanceId, drafts[2].elementInstanceId)
        val again = run.step("A", START, 6)
        assertEquals(listOf("A:START[]"), shape(again))
        assertEquals(drafts[2].elementInstanceId, again.single().elementInstanceId)
        assertEquals(listOf("A:COMPLETE[]", "End:COMPLETE[fe]"), shape(run.step("A", COMPLETE, 7)))
    }

    @Test
    fun `a boundary event that leads on is followed to its next`() {
        val escalate =
            graph(
                listOf(
                    node("Start", START_EVENT),
                    node("A", USER_TASK),
                    node("Late", BOUNDARY_EVENT, attachedToRef = "A"),
                    node("Skip", BOUNDARY_EVENT, attachedToRef = "A"),
                    node("Manager", USER_TASK),
                    node("Other", USER_TASK),
                    node("End", END_EVENT),
                ),
                listOf(
                    flow("f0", "Start", "A"),
                    flow("fm", "Late", "Manager"),
                    flow("fo", "Skip", "Other"),
                    flow("fe", "A", "End"),
                ),
            )
        val run = run(escalate)
        run.step("A", START, 1)
        conflict { run.step("A", ATE_ABORT, 2) }
        val drafts = run.step("A", ATE_ABORT, 2, next = "Manager")
        assertEquals(listOf("A:ATE_ABORT[]", "Late:COMPLETE[]", "Manager:SCHEDULE[fm]"), shape(drafts))
    }

    @Test
    fun `a non interrupting boundary or none at all cannot abort the activity`() {
        val soft =
            graph(
                listOf(
                    node("Start", START_EVENT),
                    node("A", USER_TASK),
                    node("Nudge", BOUNDARY_EVENT, attachedToRef = "A", cancelActivity = false),
                    node("B", USER_TASK),
                ),
                listOf(flow("f0", "Start", "A"), flow("fn", "Nudge", "B")),
            )
        val run = run(soft)
        run.step("A", START, 1)
        conflict { run.step("A", ATE_ABORT, 2, next = "B") }
        val plain = run(linear)
        plain.step("A", START, 1)
        conflict { plain.step("A", ATE_ABORT, 2) }
    }

    @Test
    fun `a failed activity needs the boundary to lead somewhere unique`() {
        val fork =
            graph(
                listOf(
                    node("Start", START_EVENT),
                    node("A", USER_TASK),
                    node("Bd", BOUNDARY_EVENT, attachedToRef = "A"),
                    node("X", EXCLUSIVE_GATEWAY),
                    node("B", USER_TASK),
                    node("C", USER_TASK),
                ),
                listOf(flow("f0", "Start", "A"), flow("fx", "Bd", "X"), flow("fb", "X", "B"), flow("fc", "X", "C")),
            )
        val run = run(fork)
        run.step("A", START, 1)
        conflict { run.step("A", ATE_ABORT, 2) }
        assertEquals(
            listOf("A:ATE_ABORT[]", "Bd:COMPLETE[]", "X:COMPLETE[fx]", "C:SCHEDULE[fc]"),
            shape(run.step("A", ATE_ABORT, 2, next = "C")),
        )
    }

    /** A broadcast is claimed (message branch, then Perform) or its reminder is due (timer branch, then Remind). */
    private val firstClaim =
        graph(
            listOf(
                node("Start", START_EVENT),
                node("Broadcast", USER_TASK),
                node("Gw", EVENT_BASED_GATEWAY),
                node("Timer", INTERMEDIATE_CATCH_EVENT),
                node("Claimed", INTERMEDIATE_CATCH_EVENT),
                node("Remind", USER_TASK),
                node("Perform", USER_TASK),
            ),
            listOf(
                flow("f0", "Start", "Broadcast"),
                flow("fb", "Broadcast", "Gw"),
                flow("fgt", "Gw", "Timer"),
                flow("fgm", "Gw", "Claimed"),
                flow("ftr", "Timer", "Remind"),
                flow("fcp", "Claimed", "Perform"),
            ),
        )

    private fun timed(drafts: List<ProcessEventDraft>) =
        drafts.map {
            "${it.elementId}:${it.lifecycle}@${Duration.between(t0, it.occurredAt!!).seconds}"
        }

    private fun broadcasted(): Run {
        val run = run(firstClaim)
        run.step("Broadcast", START, 1)
        return run
    }

    @Test
    fun `completing into an event-based gateway holds the token there at the completion time`() {
        val run = broadcasted()
        val drafts = run.step("Broadcast", COMPLETE, 2)
        assertEquals(listOf("Broadcast:COMPLETE@2", "Gw:COMPLETE@2"), timed(drafts))
        assertEquals(listOf("Broadcast:COMPLETE[]", "Gw:COMPLETE[fb]"), shape(drafts))
    }

    @Test
    fun `the message branch happens when the step reports it, not when the gateway was entered`() {
        val run = broadcasted()
        run.step("Broadcast", COMPLETE, 2)
        val drafts = run.step("Perform", START, 422)
        assertEquals(listOf("Claimed:COMPLETE@422", "Perform:SCHEDULE@422", "Perform:START@422"), timed(drafts))
        assertEquals(listOf("Claimed:COMPLETE[fgm]", "Perform:SCHEDULE[fcp]", "Perform:START[]"), shape(drafts))
    }

    @Test
    fun `the timer branch happens when the step reports it`() {
        val run = broadcasted()
        run.step("Broadcast", COMPLETE, 2)
        assertEquals(listOf("Timer:COMPLETE@302", "Remind:SCHEDULE@302"), timed(run.step("Remind", SCHEDULE, 302)))
    }

    @Test
    fun `a wait that is not entered by a gateway and the decisions after it also take the step time`() {
        val waiting =
            graph(
                listOf(
                    node("Start", START_EVENT),
                    node("A", USER_TASK),
                    node("X", EXCLUSIVE_GATEWAY),
                    node("Timer", INTERMEDIATE_CATCH_EVENT),
                    node("Y", EXCLUSIVE_GATEWAY),
                    node("B", USER_TASK),
                ),
                listOf(
                    flow("f0", "Start", "A"),
                    flow("fa", "A", "X"),
                    flow("fx", "X", "Timer"),
                    flow("ft", "Timer", "Y"),
                    flow("fy", "Y", "B"),
                ),
            )
        val run = run(waiting)
        run.step("A", START, 1)
        // A decision before the wait happens at once; the token stays before the catch event.
        assertEquals(listOf("A:COMPLETE@2"), timed(run.step("A", COMPLETE, 2)))
        assertEquals(
            listOf("X:COMPLETE@2", "Timer:COMPLETE@100", "Y:COMPLETE@100", "B:SCHEDULE@100", "B:START@100"),
            timed(run.step("B", START, 100)),
        )
    }

    @Test
    fun `next beyond a wait goes only as far as the wait`() {
        val run = broadcasted()
        assertEquals(listOf("Broadcast:COMPLETE@2", "Gw:COMPLETE@2"), timed(run.step("Broadcast", COMPLETE, 2, next = "Perform")))
        assertEquals(listOf("Claimed:COMPLETE@50", "Perform:SCHEDULE@50"), timed(run.step("Perform", SCHEDULE, 50)))
    }

    @Test
    fun `next beyond a catch event with no gateway before it stops before the event`() {
        val waiting =
            graph(
                listOf(
                    node("Start", START_EVENT),
                    node("A", USER_TASK),
                    node("X", EXCLUSIVE_GATEWAY),
                    node("Timer", INTERMEDIATE_CATCH_EVENT),
                    node("B", USER_TASK),
                ),
                listOf(flow("f0", "Start", "A"), flow("fa", "A", "X"), flow("fx", "X", "Timer"), flow("ft", "Timer", "B")),
            )
        val run = run(waiting)
        run.step("A", START, 1)
        assertEquals(listOf("A:COMPLETE@2", "X:COMPLETE@2"), timed(run.step("A", COMPLETE, 2, next = "B")))
        assertEquals(listOf("Timer:COMPLETE@9", "B:SCHEDULE@9"), timed(run.step("B", SCHEDULE, 9)))
    }

    @Test
    fun `a parallel gateway is not routed`() {
        val parallel =
            graph(
                listOf(
                    node("Start", START_EVENT),
                    node("A", USER_TASK),
                    node("P", PARALLEL_GATEWAY),
                    node("B", USER_TASK),
                    node("C", USER_TASK),
                ),
                listOf(flow("f0", "Start", "A"), flow("fa", "A", "P"), flow("fb", "P", "B"), flow("fc", "P", "C")),
            )
        val run = run(parallel)
        run.step("A", START, 1)
        assertEquals(listOf("A:COMPLETE[]"), shape(run.step("A", COMPLETE, 2)))
        conflict { run.step("B", SCHEDULE, 3) }
    }

    @Test
    fun `a closed case takes no step`() {
        val run = run(loop)
        run.step("A", START, 1)
        run.step("A", COMPLETE, 2)
        conflict { run.step("A", SCHEDULE, 3) }
        val aborted = run(linear)
        aborted.record(listOf(ProcessEventDraft("A", "x", PI_ABORT, emptyList(), null, emptyMap(), at(1))))
        conflict { aborted.step("A", SCHEDULE, 2) }
    }

    @Test
    fun `a case that never started has no position`() {
        conflict { Run(linear).step("A", SCHEDULE, 1) }
    }

    @Test
    fun `one walker sees the events of its earlier steps`() {
        val run = run(linear)
        val walker = ProcessTokenWalker(linear, run.events.toList(), run::newId)
        val drafts =
            listOf(
                ProcessStep("A", SCHEDULE),
                ProcessStep("A", START),
                ProcessStep("A", COMPLETE),
                ProcessStep("B", START),
                ProcessStep("B", COMPLETE),
                ProcessStep("C", START),
                ProcessStep("C", COMPLETE),
            ).flatMap { walker.apply(it, SERVER, null, at(3)) }
        assertEquals(
            listOf(
                "A:SCHEDULE[f0]",
                "A:START[]",
                "A:COMPLETE[]",
                "B:SCHEDULE[f1]",
                "B:START[]",
                "B:COMPLETE[]",
                "C:START[f2]",
                "C:COMPLETE[]",
                "End:COMPLETE[f3]",
            ),
            shape(drafts),
        )
        assertTrue(drafts.none { it.actorId != null })
        conflict { walker.apply(ProcessStep("A", SCHEDULE), SERVER, null, at(4)) }
    }

    @Test
    fun `gateway passes keep the order of the case in time`() {
        val run = run(choice)
        run.step("A", START, 1)
        run.step("A", COMPLETE, 2)
        val drafts = run.step("B", START, 100)
        val times = drafts.map { it.occurredAt!! }
        assertEquals(times.sorted(), times)
        assertTrue(Duration.between(at(2), times.first()).isZero)
    }

    @Test
    fun `a server fact completes an activity that was not started by starting it at that same moment`() {
        val run = run(linear)
        run.step("A", START, 1)
        run.step("A", COMPLETE, 2)
        // B is scheduled and nobody started it: the fact knows only its own moment.
        val drafts = run.step("B", COMPLETE, 9, origin = SERVER)
        assertEquals(listOf("B:START[]", "B:COMPLETE[]"), shape(drafts))
        assertEquals(listOf(at(9), at(9)), drafts.map { it.occurredAt })
        assertEquals(drafts[0].elementInstanceId, drafts[1].elementInstanceId)
        assertEquals(listOf("staff", "staff"), drafts.map { it.actorId })
    }

    @Test
    fun `a server fact reaches an activity the screen never scheduled when the way is unique, a screen may not`() {
        val run = run(choice)
        run.step("A", START, 1)
        run.step("A", COMPLETE, 2)
        // The token left A for the gateway; the fact names B, so the way to it is unique.
        conflict { run.step("B", COMPLETE, 9) }
        assertEquals(
            listOf("X:COMPLETE[fa]", "B:SCHEDULE[fb]", "B:START[]", "B:COMPLETE[]", "End:COMPLETE[fe1]"),
            shape(run.step("B", COMPLETE, 9, origin = SERVER)),
        )
    }

    @Test
    fun `a server fact completes the started activity before the one it completes, all at its moment`() {
        val run = run(linear)
        run.step("A", START, 1)
        val drafts = run.step("B", COMPLETE, 9, origin = SERVER)
        assertEquals(listOf("A:COMPLETE[]", "B:SCHEDULE[f1]", "B:START[]", "B:COMPLETE[]"), shape(drafts))
        assertEquals(List(4) { at(9) }, drafts.map { it.occurredAt })
        // A's own instance completes, and B's three events are one instance.
        assertEquals(run.events[1].elementInstanceId, drafts[0].elementInstanceId)
        assertEquals(
            1,
            drafts
                .drop(1)
                .map { it.elementInstanceId }
                .distinct()
                .size,
        )
        assertEquals(List(4) { "staff" }, drafts.map { it.actorId })
        // A late screen COMPLETE of A finds it passed.
        conflict { run.step("A", COMPLETE, 10) }
    }

    @Test
    fun `a server fact starts an activity that only waited before it completes it`() {
        val run = run(linear)
        run.step("A", SCHEDULE, 1)
        assertEquals(
            listOf("A:START[]", "A:COMPLETE[]", "B:SCHEDULE[f1]", "B:START[]", "B:COMPLETE[]"),
            shape(run.step("B", COMPLETE, 9, origin = SERVER)),
        )
    }

    @Test
    fun `a server fact carries every activity on the way, machine ones included`() {
        val run = run(linear)
        run.step("A", START, 1)
        val drafts = run.step("C", COMPLETE, 9, origin = SERVER)
        assertEquals(
            listOf("A:COMPLETE[]", "B:SCHEDULE[f1]", "B:START[]", "B:COMPLETE[]", "C:START[f2]", "C:COMPLETE[]", "End:COMPLETE[f3]"),
            shape(drafts),
        )
        assertEquals(List(7) { at(9) }, drafts.map { it.occurredAt })
        // The caller names who does the requested activity (the service gives a machine's nobody); the others are told by lane and kind.
        assertEquals(List(6) { "staff" } + null, drafts.map { it.actorId })
    }

    /** A decides between B and C, which meet again at D. */
    private val diamond =
        graph(
            listOf(
                node("Start", START_EVENT),
                node("A", USER_TASK),
                node("X", EXCLUSIVE_GATEWAY),
                node("B", USER_TASK),
                node("C", USER_TASK),
                node("M", EXCLUSIVE_GATEWAY),
                node("D", USER_TASK),
                node("End", END_EVENT),
            ),
            listOf(
                flow("f0", "Start", "A"),
                flow("fa", "A", "X"),
                flow("fb", "X", "B"),
                flow("fc", "X", "C"),
                flow("fm1", "B", "M"),
                flow("fm2", "C", "M"),
                flow("fd", "M", "D"),
                flow("fe", "D", "End"),
            ),
        )

    @Test
    fun `a server fact over a choice it cannot settle is a conflict and records nothing, unless it names the way`() {
        val run = run(diamond)
        run.step("A", START, 1)
        val recorded = run.events.size
        conflict { run.step("D", COMPLETE, 9, origin = SERVER) }
        conflict { run.step("D", COMPLETE, 9, origin = SERVER, via = "Nope") }
        assertEquals(recorded, run.events.size)
        assertEquals(
            listOf(
                "A:COMPLETE[]",
                "X:COMPLETE[fa]",
                "C:SCHEDULE[fc]",
                "C:START[]",
                "C:COMPLETE[]",
                "M:COMPLETE[fm2]",
                "D:SCHEDULE[fd]",
                "D:START[]",
                "D:COMPLETE[]",
                "End:COMPLETE[fe]",
            ),
            shape(run.step("D", COMPLETE, 9, origin = SERVER, via = "C")),
        )
    }

    @Test
    fun `a server fact never goes back, nor past a wait, nor completes while another activity is behind and unreachable`() {
        val run = run(linear)
        run.step("A", START, 1)
        run.step("A", COMPLETE, 2)
        run.step("B", START, 3)
        val recorded = run.events.size
        conflict { run.step("A", COMPLETE, 9, origin = SERVER) }
        assertEquals(recorded, run.events.size)
    }

    @Test
    fun `only a completion by a server fact names the way it went through`() {
        val run = run(diamond)
        run.step("A", START, 1)
        invalid { run.step("D", COMPLETE, 9, via = "C") }
        invalid { run.step("D", START, 9, origin = SERVER, via = "C") }
    }

    /** Two lanes: the clerk's A and B, and the guest's declaration marker between them. The end event closes the process. */
    private val lanes =
        graph(
            listOf(
                node("Start", START_EVENT, lane = "Lane_Guest"),
                node("A", USER_TASK, lane = "Lane_Clerk"),
                node("G", INTERMEDIATE_THROW_EVENT, lane = "Lane_Guest"),
                node("B", USER_TASK, lane = "Lane_Clerk"),
                node("X", EXCLUSIVE_GATEWAY, lane = "Lane_Clerk"),
                node("End", END_EVENT, lane = "Lane_Clerk"),
            ),
            listOf(
                flow("f0", "Start", "A"),
                flow("f1", "A", "G"),
                flow("f2", "G", "X"),
                flow("f3", "X", "B"),
                flow("f4", "B", "End"),
            ),
        )

    @Test
    fun `a node passed on the way has the actor only in the lane of the requested activity`() {
        val run = run(lanes)
        run.step("A", START, 1)
        val drafts = run.step("A", COMPLETE, 2)
        assertEquals(listOf("A:COMPLETE[]", "G:COMPLETE[f1]", "X:COMPLETE[f2]", "B:SCHEDULE[f3]"), shape(drafts))
        // The guest's marker is nobody's here; the clerk's gateway and the task scheduled for the clerk are the clerk's.
        assertEquals(listOf("staff", null, "staff", "staff"), drafts.map { it.actorId })
        run.step("B", START, 3)
        val last = run.step("B", COMPLETE, 4)
        assertEquals(listOf("B:COMPLETE[]", "End:COMPLETE[f4]"), shape(last))
        assertEquals(listOf("staff", null), last.map { it.actorId })
    }
}
