package com.diid.stayflow.analytic.adapter.outbound

import com.diid.stayflow.analytic.adapter.outbound.diflow.HttpDiflowEventPublisher
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishOutcome
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishResult
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.time.Instant

class HttpDiflowEventPublisherTest {
    private val json = jacksonObjectMapper()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    private var status = 201
    private var authorization: String? = null
    private var body: Map<String, Any?> = emptyMap()
    private var answer: String? = null

    init {
        server.createContext("/api/workflow/events") { exchange ->
            authorization = exchange.requestHeaders.getFirst("Authorization")
            body = json.readValue(exchange.requestBody.readAllBytes(), Map::class.java).mapKeys { it.key as String }
            val bytes = answer?.toByteArray()
            exchange.sendResponseHeaders(status, bytes?.size?.toLong() ?: -1)
            bytes?.let { exchange.responseBody.write(it) }
            exchange.close()
        }
        server.start()
    }

    @AfterEach fun stop() = server.stop(0)

    private val event =
        ProcessEvent.record(
            "event",
            "stayflow",
            "hotel",
            "2.0",
            "process",
            1,
            "case",
            3,
            "Task_Clean",
            "instance",
            ProcessLifecycle.COMPLETE,
            listOf("Flow_1", "Flow_2"),
            Instant.parse("2026-09-17T01:02:03.123456Z"),
            null,
            mapOf("request_id" to "request"),
            Instant.parse("2026-09-17T01:02:04Z"),
        )

    private fun publisher(baseUrl: String = "http://127.0.0.1:${server.address.port}/") =
        HttpDiflowEventPublisher(baseUrl, "machine-token", json)

    @Test fun `posts the outbox fact with bearer credentials`() {
        assertEquals(ProcessEventPublishResult(ProcessEventPublishOutcome.ACCEPTED), publisher().publish(event))
        assertEquals("Bearer machine-token", authorization)
        assertEquals(
            linkedMapOf<String, Any?>(
                "schema_version" to "2.0",
                "source" to "stayflow",
                "accommodation_id" to "hotel",
                "process_id" to "process",
                "process_version" to 1,
                "case_id" to "case",
                "event_id" to "event",
                "sequence" to 3,
                "element_id" to "Task_Clean",
                "element_instance_id" to "instance",
                "lifecycle" to "COMPLETE",
                "incoming_flow_ids" to listOf("Flow_1", "Flow_2"),
                "occurred_at" to "2026-09-17T01:02:03.123456Z",
                "actor_id" to null,
                "attributes" to mapOf("request_id" to "request"),
            ),
            body,
        )
    }

    @Test fun `maps diflow responses to delivery outcomes`() {
        val expected =
            mapOf(
                201 to ProcessEventPublishOutcome.ACCEPTED,
                200 to ProcessEventPublishOutcome.DUPLICATE,
                409 to ProcessEventPublishOutcome.REJECTED,
                422 to ProcessEventPublishOutcome.REJECTED,
                404 to ProcessEventPublishOutcome.REJECTED,
                413 to ProcessEventPublishOutcome.REJECTED,
                401 to ProcessEventPublishOutcome.RETRYABLE,
                403 to ProcessEventPublishOutcome.RETRYABLE,
                429 to ProcessEventPublishOutcome.RETRYABLE,
                500 to ProcessEventPublishOutcome.RETRYABLE,
                503 to ProcessEventPublishOutcome.RETRYABLE,
            )
        expected.forEach { (code, outcome) ->
            status = code
            assertEquals(outcome, publisher().publish(event).outcome, "HTTP $code")
        }
    }

    @Test fun `a rejection keeps diflow's error code and message on one bounded line`() {
        status = 400
        answer = """{"error":"invalid_payload","message":"lifecycle must be START\ncheck the contract"}"""
        assertEquals(
            ProcessEventPublishResult(
                ProcessEventPublishOutcome.REJECTED,
                "HTTP 400 invalid_payload: lifecycle must be START check the contract",
            ),
            publisher().publish(event),
        )
        answer = """{"error":"conflict","message":"${"m".repeat(600)}"}"""
        status = 409
        val long = publisher().publish(event).reason!!
        assertEquals(ProcessEvent.MAX_FAILURE_REASON, long.length)
        assertTrue(long.startsWith("HTTP 409 conflict: mmm"))
        // A proxy page or an empty body still names the status.
        answer = "<html>Payload Too Large</html>"
        status = 413
        assertEquals(ProcessEventPublishResult(ProcessEventPublishOutcome.REJECTED, "HTTP 413"), publisher().publish(event))
        answer = null
        status = 404
        assertEquals("HTTP 404", publisher().publish(event).reason)
        // Retryable answers carry no reason.
        answer = """{"error":"process_unavailable","message":"later"}"""
        status = 503
        assertEquals(ProcessEventPublishResult(ProcessEventPublishOutcome.RETRYABLE), publisher().publish(event))
    }

    @Test fun `unreachable diflow is unavailable and misconfiguration fails fast`() {
        val closedPort = ServerSocket(0).use { it.localPort }
        assertEquals(ProcessEventPublishOutcome.UNAVAILABLE, publisher("http://127.0.0.1:$closedPort").publish(event).outcome)
        assertThrows(IllegalArgumentException::class.java) { publisher("") }
        assertThrows(IllegalArgumentException::class.java) { HttpDiflowEventPublisher("http://127.0.0.1", " ", json) }
    }
}
