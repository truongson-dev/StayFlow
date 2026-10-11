package com.diid.stayflow.analytic.application

import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessMapLayoutReader
import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.ProcessActivityListener
import com.diid.stayflow.analytic.application.port.outbound.ProcessActivitySink
import com.diid.stayflow.analytic.application.port.outbound.ProcessInsightSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessStepFacts
import com.diid.stayflow.analytic.application.port.outbound.ProcessStepKey
import com.diid.stayflow.analytic.application.query.ListProcessMapsQuery
import com.diid.stayflow.analytic.application.query.ReadProcessMapQuery
import com.diid.stayflow.analytic.application.query.WatchProcessActivityQuery
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ListProcessMapsService
import com.diid.stayflow.analytic.application.service.ProcessMapAccess
import com.diid.stayflow.analytic.application.service.ReadProcessMapService
import com.diid.stayflow.analytic.application.service.WatchProcessActivityService
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.BpmnProcessDefinition
import com.diid.stayflow.analytic.domain.model.BpmnProcessSummary
import com.diid.stayflow.analytic.domain.model.ProcessActivity
import com.diid.stayflow.analytic.domain.model.ProcessCase
import com.diid.stayflow.analytic.domain.model.ProcessCaseStep
import com.diid.stayflow.analytic.domain.model.ProcessDetection
import com.diid.stayflow.analytic.domain.model.ProcessHealth
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.model.TransitionDetection
import com.diid.stayflow.analytic.domain.model.health
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ProcessMapServicesTest {
    private val xml = """<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
        xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI">
        <bpmn:process id="Process_GuestServiceRequest"><bpmn:laneSet><bpmn:lane id="Lane" name="Guest"/></bpmn:laneSet>
        <bpmn:startEvent id="Start"/><bpmn:userTask id="Task" name="Serve"/>
        <bpmn:intermediateCatchEvent id="Timer"><bpmn:timerEventDefinition/></bpmn:intermediateCatchEvent>
        <bpmn:sequenceFlow id="Flow" name="go" sourceRef="Start" targetRef="Task"/><bpmn:sequenceFlow id="Undrawn" sourceRef="Task" targetRef="Timer"/></bpmn:process>
        <bpmndi:BPMNDiagram><bpmndi:BPMNPlane>
        <bpmndi:BPMNShape bpmnElement="Task"><dc:Bounds x="10" y="20" width="100" height="80"/></bpmndi:BPMNShape>
        <bpmndi:BPMNShape bpmnElement="Timer"><dc:Bounds x="200" y="40" width="36" height="36"/><bpmndi:BPMNLabel><dc:Bounds x="190" y="80" width="56" height="14"/></bpmndi:BPMNLabel></bpmndi:BPMNShape>
        <bpmndi:BPMNShape bpmnElement="Lane"><dc:Bounds x="0" y="0" width="400" height="200"/></bpmndi:BPMNShape>
        <bpmndi:BPMNShape bpmnElement="Ghost"><dc:Bounds x="0" y="0" width="1" height="1"/></bpmndi:BPMNShape>
        <bpmndi:BPMNEdge bpmnElement="Flow"><di:waypoint x="1" y="2"/><di:waypoint x="3.5" y="4"/></bpmndi:BPMNEdge>
        </bpmndi:BPMNPlane></bpmndi:BPMNDiagram></bpmn:definitions>"""
    private var active: Int? = 1
    private var listed =
        listOf(
            BpmnProcessSummary("Process_GuestServiceRequest", 1, "Guest request", "Serve the room"),
            BpmnProcessSummary("Process_CheckIn", 2, "Check-in", null),
        )
    private val processes =
        object : BpmnProcessRepository {
            override fun activeProcesses() = listed

            override fun activeVersion(processId: String) = active

            override fun definition(
                processId: String,
                version: Int,
            ) = BpmnProcessDefinition(processId, version, "Guest request", null, xml)
        }
    private var actor = AnalyticActor("STAFF", "manager", "hotel")
    private val required = mutableListOf<Triple<AnalyticActor, String, String>>()
    private var denied = false
    private val authorization =
        AnalyticAuthorization { actor, accommodationId, permission ->
            required += Triple(actor, accommodationId, permission)
            if (denied) throw AnalyticFailure("ANALYTIC_ACCESS_DENIED", AnalyticFailureKind.FORBIDDEN, "Operation is not permitted")
        }
    private var detection: ProcessDetection? =
        ProcessDetection(
            1,
            true,
            120,
            120,
            listOf(TransitionDetection("Start", "Task", "RED", 0.9, 1.0, 20, 100, 266.0, 60.0, 4.4, 20, listOf("slower_than_baseline"))),
        )
    private val insights =
        object : ProcessInsightSource {
            val tenants = mutableListOf<String>()
            var listener: ProcessActivityListener? = null
            var closed = 0
            val silent = mutableSetOf<String>()

            override fun detection(
                processId: String,
                accommodationId: String,
            ): ProcessDetection? {
                tenants += accommodationId
                return detection.takeUnless {
                    processId in
                        silent
                }
            }

            override fun activity(
                processId: String,
                accommodationId: String,
            ) = ProcessActivity(mapOf("Task" to 2, "Timer" to 1), emptyList()).takeUnless {
                processId in
                    silent
            }

            override fun watch(
                processId: String,
                accommodationId: String,
                listener: ProcessActivityListener,
            ): AutoCloseable {
                tenants += accommodationId
                this.listener = listener
                return AutoCloseable { closed++ }
            }
        }
    private val read = ReadProcessMapService({ actor }, authorization, processes, DomProcessMapLayoutReader(), insights, AnalyticBoundary())
    private val watch =
        WatchProcessActivityService({ actor }, authorization, processes, insights, AnalyticBoundary(), { _, _, _ -> emptyMap() })
    private val list = ListProcessMapsService({ actor }, authorization, processes, insights, AnalyticBoundary())
    private val process = "Process_GuestServiceRequest"

    private class Sink : ProcessActivitySink {
        val sent = mutableListOf<ProcessActivity>()
        var keepAlives = 0
        var closed = false
        var failing = false
        private val closeActions = mutableListOf<() -> Unit>()

        override fun send(activity: ProcessActivity) {
            check(!failing) { "client gone" }
            sent += activity
        }

        override fun keepAlive() {
            check(!failing) { "client gone" }
            keepAlives++
        }

        override fun close() {
            if (!closed) {
                closed = true
                closeActions.forEach { it() }
            }
        }

        override fun onClose(action: () -> Unit) {
            if (closed) action() else closeActions += action
        }
    }

    @Test fun `the drawing joins shapes to their elements and paints containers first`() {
        val map = read.execute(ReadProcessMapQuery("hotel", process))
        assertEquals(listOf(Triple(actor, "hotel", "analytic.process.monitor")), required)
        assertEquals(listOf("hotel"), insights.tenants)
        assertEquals(listOf("Lane:lane", "Task:userTask", "Timer:intermediateCatchEvent"), map.nodes.map { "${it.id}:${it.type}" })
        assertEquals(listOf("Guest", "Serve", null), map.nodes.map { it.name })
        assertEquals(listOf(null, null, "timer"), map.nodes.map { it.eventDefinition })
        assertEquals(100.0, map.nodes[1].bounds.width)
        assertEquals(190.0, map.nodes[2].labelBounds!!.x)
        val edge = map.edges.single()
        assertEquals(listOf("Flow", "Start", "Task", "go"), listOf(edge.id, edge.sourceId, edge.targetId, edge.name))
        assertEquals(listOf(1.0 to 2.0, 3.5 to 4.0), edge.waypoints.map { it.x to it.y })
        assertEquals(
            "RED",
            map.detection!!
                .transitions
                .single()
                .status,
        )
    }

    @Test fun `the drawing is served without verdicts while DiFlow cannot answer`() {
        detection = null
        val map = read.execute(ReadProcessMapQuery("hotel", process))
        assertNull(map.detection)
        assertEquals(3, map.nodes.size)
    }

    @Test fun `an installation without DiFlow says so, apart from DiFlow not answering now`() {
        detection = null
        assertTrue(read.execute(ReadProcessMapQuery("hotel", process)).analysisEnabled)
        val disabled =
            object : ProcessInsightSource by insights {
                override val enabled = false
            }
        val map = ReadProcessMapService({ actor }, authorization, processes, DomProcessMapLayoutReader(), disabled, AnalyticBoundary())
        assertFalse(map.execute(ReadProcessMapQuery("hotel", process)).analysisEnabled)
        val listed = ListProcessMapsService({ actor }, authorization, processes, disabled, AnalyticBoundary())
        assertFalse(listed.execute(ListProcessMapsQuery("hotel")).analysisEnabled)
    }

    @Test fun `the list names every active process with its worst verdict and leaves silent ones unscored`() {
        detection =
            ProcessDetection(
                1,
                true,
                120,
                120,
                listOf("GREEN", "ORANGE", "YELLOW", "INSUFFICIENT_DATA").map {
                    TransitionDetection("Start", "Task", it, 0.5, 1.0, 20, 100, 60.0, 60.0, 1.0, 0, emptyList())
                },
            )
        insights.silent += "Process_CheckIn"
        val listed = list.execute(ListProcessMapsQuery("hotel"))
        assertTrue(listed.analysisEnabled)
        val items = listed.items
        assertEquals(listOf(Triple(actor, "hotel", "analytic.process.monitor")), required)
        assertEquals(
            listOf(
                "Process_GuestServiceRequest:1:Guest request:Serve the room:ORANGE:2:3",
                "Process_CheckIn:2:Check-in:null:null:null:null",
            ),
            items.map {
                "${it.processId}:${it.processVersion}:${it.name}:${it.description}:${it.status}:${it.attentionCount}:${it.activeCount}"
            },
        )
    }

    @Test fun `a process has no verdict of its own until DiFlow scores a step`() {
        val red = TransitionDetection("Start", "Task", "RED", 0.9, 1.0, 20, 100, 266.0, 60.0, 4.4, 20, emptyList())
        assertEquals(ProcessHealth("INSUFFICIENT_DATA", 0), ProcessDetection(1, false, 3, 120, listOf(red)).health())
        assertEquals(
            ProcessHealth("INSUFFICIENT_DATA", 0),
            ProcessDetection(1, true, 120, 120, listOf(red.copy(status = "INSUFFICIENT_DATA"))).health(),
        )
        assertEquals(ProcessHealth("GREEN", 0), ProcessDetection(1, true, 120, 120, listOf(red.copy(status = "GREEN"))).health())
        assertEquals(ProcessHealth("RED", 1), ProcessDetection(1, true, 120, 120, listOf(red, red.copy(status = "GREEN"))).health())
    }

    @Test fun `a denied actor reads nothing and an inactive process is not found`() {
        denied = true
        assertEquals(
            AnalyticOperationFailureKind.FORBIDDEN,
            assertThrows(AnalyticOperationException::class.java) {
                read.execute(ReadProcessMapQuery("hotel", process))
            }.kind,
        )
        assertEquals(
            AnalyticOperationFailureKind.FORBIDDEN,
            assertThrows(AnalyticOperationException::class.java) {
                watch.execute(WatchProcessActivityQuery("hotel", process), Sink())
            }.kind,
        )
        assertTrue(insights.tenants.isEmpty())
        assertEquals(
            AnalyticOperationFailureKind.FORBIDDEN,
            assertThrows(AnalyticOperationException::class.java) {
                list.execute(ListProcessMapsQuery("hotel"))
            }.kind,
        )
        assertTrue(insights.tenants.isEmpty())
        denied = false
        active = null
        assertEquals(
            AnalyticOperationFailureKind.NOT_FOUND,
            assertThrows(AnalyticOperationException::class.java) {
                read.execute(ReadProcessMapQuery("hotel", process))
            }.kind,
        )
        assertEquals(
            AnalyticOperationFailureKind.NOT_FOUND,
            assertThrows(AnalyticOperationException::class.java) {
                watch.execute(WatchProcessActivityQuery("hotel", process), Sink())
            }.kind,
        )
        assertTrue(insights.tenants.isEmpty())
    }

    @Test fun `the live relay sends activity only when it moves and releases DiFlow when the client leaves`() {
        val sink = Sink()
        watch.execute(WatchProcessActivityQuery("hotel", process), sink)
        assertEquals(listOf("hotel"), insights.tenants)
        val listener = insights.listener!!
        val standing =
            ProcessActivity(
                mapOf("Task" to 2),
                listOf(
                    ProcessCase("case-1", "RUNNING", 4, listOf(ProcessCaseStep("Task", 4, listOf("Flow"), "ACTIVE", "2026-09-19T01:00Z"))),
                ),
            )
        val moved = standing.copy(cases = listOf(standing.cases.single().copy(lastSequence = 5)))
        listener.activity(standing)
        listener.activity(standing.copy())
        listener.idle()
        listener.activity(moved)
        assertEquals(listOf(standing, moved), sink.sent)
        assertEquals(1, sink.keepAlives)
        sink.failing = true
        listener.idle()
        assertTrue(sink.closed)
        assertEquals(1, insights.closed)
    }

    @Test fun `same node lifecycle updates reach viewers without replaying or changing the DiFlow count`() {
        val sink = Sink()
        var lifecycle = ProcessLifecycle.SUSPEND
        var reads = 0
        val enriched =
            WatchProcessActivityService(
                { actor },
                authorization,
                processes,
                insights,
                AnalyticBoundary(),
                { processId, hotel, snapshot ->
                    assertEquals(process, processId)
                    assertEquals("hotel", hotel)
                    assertEquals(1, snapshot.cases.size)
                    reads++
                    mapOf(ProcessStepKey("case", 1) to ProcessStepFacts("instance", lifecycle, null, null, null, false))
                },
            )
        enriched.execute(WatchProcessActivityQuery("hotel", process), sink)
        val paused =
            ProcessActivity(
                mapOf("Task" to 1),
                listOf(
                    ProcessCase("case", "RUNNING", 2, listOf(ProcessCaseStep("Task", 1, listOf("Flow"), "ACTIVE", "2026-09-19T01:00Z"))),
                ),
            )
        insights.listener!!.activity(paused)
        insights.listener!!.activity(paused.copy())
        assertEquals(1, reads)
        assertEquals(
            ProcessLifecycle.SUSPEND,
            sink.sent
                .single()
                .cases
                .single()
                .steps
                .single()
                .lifecycle,
        )
        assertEquals(paused.activeTokens, sink.sent.single().activeTokens)
        lifecycle = ProcessLifecycle.RESUME
        insights.listener!!.activity(paused.copy(cases = listOf(paused.cases.single().copy(lastSequence = 3))))
        assertEquals(2, reads)
        assertEquals(
            ProcessLifecycle.RESUME,
            sink.sent
                .last()
                .cases
                .single()
                .steps
                .single()
                .lifecycle,
        )
        assertEquals(
            1L,
            sink.sent
                .last()
                .cases
                .single()
                .steps
                .single()
                .sequence,
        )
    }

    @Test fun `an open live stream is cut at the next DiFlow keep-alive once access ends and judges the actor who opened it`() {
        val sink = Sink()
        watch.execute(WatchProcessActivityQuery("hotel", process), sink)
        val opener = actor
        actor = AnalyticActor("STAFF", "someone-else", "hotel")
        val listener = insights.listener!!
        listener.idle()
        assertEquals(1, sink.keepAlives)
        assertEquals(opener, required.last().first)
        // The hotel's plan ended (or the permission was withdrawn): the next keep-alive closes the stream.
        denied = true
        listener.idle()
        assertTrue(sink.closed)
        assertEquals(1, sink.keepAlives)
        assertEquals(1, insights.closed)
        assertEquals(ProcessMapAccess.PERMISSION, required.last().third)
    }

    @Test fun `activity is not delivered to a viewer whose access ended`() {
        val sink = Sink()
        watch.execute(WatchProcessActivityQuery("hotel", process), sink)
        denied = true
        insights.listener!!.activity(ProcessActivity(mapOf("Task" to 1), emptyList()))
        assertTrue(sink.closed)
        assertTrue(sink.sent.isEmpty())
        assertEquals(1, insights.closed)
    }

    @Test fun `losing DiFlow ends the client stream`() {
        val sink = Sink()
        watch.execute(WatchProcessActivityQuery("hotel", process), sink)
        insights.listener!!.lost()
        assertTrue(sink.closed)
        assertEquals(1, insights.closed)
    }
}
