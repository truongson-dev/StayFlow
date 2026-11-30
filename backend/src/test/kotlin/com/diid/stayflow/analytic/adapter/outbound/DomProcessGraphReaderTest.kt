package com.diid.stayflow.analytic.adapter.outbound

import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessGraphReader
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.ProcessGraph
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class DomProcessGraphReaderTest {
    private val reader = DomProcessGraphReader()

    /** The XML a migration seeded for version 1 of [processId]. */
    private fun seeded(
        migration: String,
        processId: String,
    ): ProcessGraph {
        val sql =
            checkNotNull(javaClass.getResourceAsStream("/db/migration/$migration")).readBytes().toString(Charsets.UTF_8)
        val xml = Regex("'$processId', 1, \\\$bpmn\\\$(.*?)\\\$bpmn\\\$", RegexOption.DOT_MATCHES_ALL).find(sql)!!.groupValues[1]
        return reader.read(processId, 1, xml)
    }

    private val checkIn get() = seeded("V0_1_3__allow_guest_qr_ready_notifications.sql", "Process_CheckIn")
    private val checkout get() = seeded("V0_1_3__allow_guest_qr_ready_notifications.sql", "Process_Checkout")
    private val staffTask get() = seeded("V0_1_5__separate_persistent_login_from_work_shifts.sql", "Process_StaffTask")
    private val guestServiceRequest get() = seeded("V0_0_0__create_schema_and_seed_reference_data.sql", "Process_GuestServiceRequest")

    private fun ProcessGraph.count(kind: ProcessNodeKind) = nodes.count { it.kind == kind }

    @Test
    fun `the seeded check-in model is read whole`() {
        val graph = checkIn
        assertEquals(1, graph.count(ProcessNodeKind.START_EVENT))
        assertEquals(14, graph.count(ProcessNodeKind.USER_TASK))
        assertEquals(6, graph.count(ProcessNodeKind.EXCLUSIVE_GATEWAY))
        assertEquals(1, graph.count(ProcessNodeKind.SERVICE_TASK))
        assertEquals(1, graph.count(ProcessNodeKind.END_EVENT))
        assertEquals(25, graph.flows.size)
        assertEquals(1, graph.startEvents().size)
        assertEquals("Lane_Guest", graph.node("Task_GuestAccessPWA")?.lane)
        assertEquals("Lane_Receptionist", graph.node("Task_ApproveCheckIn")?.lane)
    }

    @Test
    fun `the seeded checkout model keeps its manual task, waits and machine steps`() {
        val graph = checkout
        assertEquals(ProcessNodeKind.MANUAL_TASK, graph.node("Task_ReturnKey")?.kind)
        assertEquals(1, graph.count(ProcessNodeKind.MANUAL_TASK))
        assertEquals(11, graph.count(ProcessNodeKind.USER_TASK))
        assertEquals(5, graph.count(ProcessNodeKind.SERVICE_TASK))
        assertEquals(10, graph.count(ProcessNodeKind.EXCLUSIVE_GATEWAY))
        assertEquals(2, graph.count(ProcessNodeKind.EVENT_BASED_GATEWAY))
        assertEquals(4, graph.count(ProcessNodeKind.INTERMEDIATE_CATCH_EVENT))
        assertEquals(44, graph.flows.size)
        assertEquals(setOf("Lane_Housekeeping", "Lane_Reception", "Lane_Guest"), graph.nodes.mapNotNull { it.lane }.toSet())
    }

    @Test
    fun `the seeded guest service request and staff task models are read`() {
        val request = guestServiceRequest
        assertEquals(6, request.count(ProcessNodeKind.USER_TASK))
        assertEquals(3, request.count(ProcessNodeKind.SERVICE_TASK))
        assertEquals(2, request.count(ProcessNodeKind.EVENT_BASED_GATEWAY))
        assertEquals(3, request.count(ProcessNodeKind.INTERMEDIATE_CATCH_EVENT))
        assertEquals(20, request.flows.size)
        val task = staffTask
        assertEquals(2, task.count(ProcessNodeKind.USER_TASK))
        assertEquals(3, task.flows.size)
        assertTrue(task.nodes.all { it.lane == null })
    }

    @Test
    fun `no seeded model has a boundary event yet`() {
        listOf(checkIn, checkout, guestServiceRequest, staffTask).forEach {
            assertEquals(0, it.count(ProcessNodeKind.BOUNDARY_EVENT), it.processId)
        }
    }

    @Test
    fun `every seeded flow joins two nodes of its process and every activity can be routed to`() {
        listOf(checkIn, checkout, guestServiceRequest, staffTask).forEach { graph ->
            graph.flows.forEach {
                assertTrue(graph.node(it.sourceRef) != null && graph.node(it.targetRef) != null, "${graph.processId} ${it.id}")
            }
            graph.nodes.filter { it.kind.activity }.forEach {
                assertTrue(graph.flows.any { flow -> flow.targetRef == it.id }, "${graph.processId} ${it.id} has an incoming flow")
            }
        }
    }

    private fun definition(process: String) =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Definitions_1">
          <bpmn:process id="Process_Test" isExecutable="false">
            $process
          </bpmn:process>
        </bpmn:definitions>
        """.trimIndent()

    @Test
    fun `a boundary event reads the activity it is attached to and whether it interrupts`() {
        val graph =
            reader.read(
                "Process_Test",
                2,
                definition(
                    """
                    <bpmn:laneSet id="LaneSet_1">
                      <bpmn:lane id="Lane_Desk"><bpmn:flowNodeRef>Task_A</bpmn:flowNodeRef><bpmn:flowNodeRef>Back</bpmn:flowNodeRef></bpmn:lane>
                    </bpmn:laneSet>
                    <bpmn:startEvent id="Start"/>
                    <bpmn:userTask id="Task_A" name="A"/>
                    <bpmn:boundaryEvent id="Back" name="Back" attachedToRef="Task_A"><bpmn:outgoing>fb</bpmn:outgoing></bpmn:boundaryEvent>
                    <bpmn:boundaryEvent id="Nudge" attachedToRef="Task_A" cancelActivity="false"/>
                    <bpmn:exclusiveGateway id="X" default="fx"/>
                    <bpmn:userTask id="Task_B"/>
                    <bpmn:sequenceFlow id="f0" sourceRef="Start" targetRef="Task_A"/>
                    <bpmn:sequenceFlow id="fb" sourceRef="Back" targetRef="X"/>
                    <bpmn:sequenceFlow id="fx" sourceRef="X" targetRef="Task_B"/>
                    <bpmn:sequenceFlow id="fy" sourceRef="X" targetRef="Task_A"/>
                    """,
                ),
            )
        assertEquals(2, graph.version)
        assertEquals("Task_A", graph.node("Back")?.attachedToRef)
        assertTrue(graph.node("Back")!!.cancelActivity)
        assertEquals(false, graph.node("Nudge")!!.cancelActivity)
        assertEquals("Lane_Desk", graph.node("Back")?.lane)
        assertEquals(listOf("Back"), graph.interruptingBoundaries("Task_A").map { it.id })
        assertEquals(listOf("fx", "fy"), graph.outgoing("X").map { it.id })
    }

    private fun unreadable(xml: String) {
        val failure = assertThrows(AnalyticFailure::class.java) { reader.read("Process_Test", 1, xml) }
        assertEquals(AnalyticFailureKind.UNAVAILABLE, failure.kind)
        assertEquals("ANALYTIC_PROCESS_GRAPH_UNREADABLE", failure.code)
    }

    @Test
    fun `a definition that is not the process, not XML or not a graph is unreadable`() {
        unreadable("not xml")
        unreadable(definition("").replace("Process_Test", "Process_Other"))
        unreadable(definition("""<bpmn:task id="Task_Plain"/>"""))
        unreadable(definition("""<bpmn:startEvent id="S"/><bpmn:sequenceFlow id="f" sourceRef="S" targetRef="Nowhere"/>"""))
        unreadable(definition("""<bpmn:startEvent id="S"/><bpmn:startEvent id="S"/>"""))
        unreadable(definition("""<bpmn:boundaryEvent id="B" attachedToRef="Nowhere"/>"""))
    }

    @Test
    fun `a definition with a DTD is refused`() {
        unreadable(
            """<?xml version="1.0"?><!DOCTYPE d [<!ENTITY e "x">]><bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"/>""",
        )
    }
}
