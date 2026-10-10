package com.diid.stayflow.analytic.adapter.outbound

import com.diid.stayflow.analytic.adapter.outbound.diflow.HttpDiflowInsightSource
import com.diid.stayflow.analytic.application.port.outbound.ProcessActivityListener
import com.diid.stayflow.analytic.domain.model.ProcessActivity
import com.diid.stayflow.analytic.domain.model.ProcessCase
import com.diid.stayflow.analytic.domain.model.ProcessCaseStep
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class HttpDiflowInsightSourceTest {
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    private var status = 200
    private val queries = CopyOnWriteArrayList<String>()
    private val release = CountDownLatch(1)
    private val disconnected = CountDownLatch(1)

    private companion object {
        const val TOKEN =
            "{\"case_id\":\"case-1\",\"status\":\"RUNNING\",\"last_sequence\":7," +
                "\"steps\":[{\"element_id\":\"B\",\"sequence\":7,\"incoming_flow_ids\":[\"Flow_AB\"]," +
                "\"status\":\"ACTIVE\",\"entered_at\":\"2026-09-19T01:00Z\"}]}"
    }

    init {
        server.executor = Executors.newCachedThreadPool()
        server.createContext("/api/optimization/bottleneck/Process_A/detection") { exchange ->
            queries += exchange.requestURI.rawQuery
            val body =
                """{"bpmn_id":"Process_A","process_version":3,"unlocked":true,"finished_cases":123,"required_cases":120,"transitions":[
                {"from_activity_id":"A","activity_id":"B","status":"RED","score":0.97,"confidence":1.0,"current_count":20,"baseline_count":100,
                 "current_median":266.46,"baseline_median":59.8,"slowdown_ratio":4.45,"delayed_count":20,"reasons":["slower_than_baseline"]},
                {"from_activity_id":null,"activity_id":"A","status":"INSUFFICIENT_DATA","score":null,"confidence":0.0,"current_count":0,"baseline_count":8,
                 "current_median":0.0,"baseline_median":0.0,"reasons":["not_enough_samples"]}]}""".toByteArray()
            exchange.sendResponseHeaders(status, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }
        server.createContext("/api/monitor/live/Process_A") { exchange ->
            queries += exchange.requestURI.rawQuery
            val body = "{\"bpmn_id\":\"Process_A\",\"active_tasks\":{\"B\":2,\"C\":1},\"tokens\":[$TOKEN]}".toByteArray()
            exchange.sendResponseHeaders(status, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }
        server.createContext("/api/monitor/live/Process_A/stream") { exchange ->
            queries += exchange.requestURI.rawQuery
            exchange.responseHeaders.add("Content-Type", "text/event-stream")
            exchange.sendResponseHeaders(status, 0)
            try {
                exchange.responseBody.use { out ->
                    out.write("data:{\"active_tasks\":{\"B\":2},\"tokens\":[$TOKEN]}\n\n:keep-alive\n\n".toByteArray())
                    out.flush()
                    release.await(5, TimeUnit.SECONDS)
                    // A closed reader surfaces as a failed write.
                    repeat(50) {
                        out.write(":keep-alive\n\n".toByteArray())
                        out.flush()
                        Thread.sleep(20)
                    }
                }
            } catch (_: Exception) {
                disconnected.countDown()
            }
        }
        server.start()
    }

    @AfterEach fun stop() {
        release.countDown()
        server.stop(0)
    }

    private fun source(baseUrl: String = "http://127.0.0.1:${server.address.port}/") =
        HttpDiflowInsightSource(baseUrl, "machine-token", jacksonObjectMapper())

    private val case =
        ProcessCase("case-1", "RUNNING", 7, listOf(ProcessCaseStep("B", 7, listOf("Flow_AB"), "ACTIVE", "2026-09-19T01:00Z")))

    private class Listener : ProcessActivityListener {
        val seen = CopyOnWriteArrayList<ProcessActivity>()
        val idle = CountDownLatch(1)
        val lost = CountDownLatch(1)

        override fun activity(activity: ProcessActivity) {
            seen += activity
        }

        override fun idle() = idle.countDown()

        override fun lost() = lost.countDown()
    }

    @Test fun `detection names the accommodation as the tenant and keeps unscored transitions`() {
        val detection = source().detection("Process_A", "hotel a")!!
        assertEquals(listOf("tenant_id=hotel%20a"), queries)
        assertEquals(listOf(3, 123, 120), listOf(detection.processVersion, detection.finishedCases, detection.requiredCases))
        assertTrue(detection.unlocked)
        val (scored, unscored) = detection.transitions
        assertEquals(listOf("A", "B", "RED"), listOf(scored.fromElementId, scored.elementId, scored.status))
        assertEquals(
            listOf(0.97, 266.46, 59.8, 4.45),
            listOf(scored.score, scored.currentMedianSeconds, scored.baselineMedianSeconds, scored.slowdownRatio),
        )
        assertEquals(20, scored.delayedCount)
        assertNull(unscored.fromElementId)
        assertNull(unscored.score)
        assertNull(unscored.slowdownRatio)
        assertNull(unscored.delayedCount)
    }

    @Test fun `an unanswering DiFlow yields no detection instead of failing`() {
        status = 503
        assertNull(source().detection("Process_A", "hotel"))
        val free = ServerSocket(0).use { it.localPort }
        assertNull(source("http://127.0.0.1:$free").detection("Process_A", "hotel"))
    }

    @Test fun `the live stream relays cases with their counts and heartbeats until it is closed`() {
        val listener = Listener()
        val watch = source().watch("Process_A", "hotel", listener)
        assertTrue(listener.idle.await(5, TimeUnit.SECONDS))
        assertEquals(listOf(ProcessActivity(mapOf("B" to 2), listOf(case))), listener.seen)
        assertEquals(listOf("tenant_id=hotel"), queries)
        watch.close()
        // Closing must interrupt an idle reader without waiting for DiFlow to send another line.
        assertTrue(listener.lost.await(5, TimeUnit.SECONDS))
        release.countDown()
        assertTrue(disconnected.await(5, TimeUnit.SECONDS))
    }

    @Test fun `the live snapshot counts standing work and is absent while DiFlow cannot answer`() {
        val activity = source().activity("Process_A", "hotel a")!!
        assertEquals(listOf("tenant_id=hotel%20a"), queries)
        assertEquals(3, activity.activeCount)
        assertEquals(listOf(case), activity.cases)
        status = 503
        assertNull(source().activity("Process_A", "hotel"))
    }

    @Test fun `a refused live stream is reported as lost`() {
        status = 503
        val listener = Listener()
        source().watch("Process_A", "hotel", listener)
        assertTrue(listener.lost.await(5, TimeUnit.SECONDS))
        assertTrue(listener.seen.isEmpty())
    }
}
