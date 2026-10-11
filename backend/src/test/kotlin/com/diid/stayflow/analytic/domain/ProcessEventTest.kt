package com.diid.stayflow.analytic.domain

import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.service.ProcessEventBackoff
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant

class ProcessEventTest {
    private val now = Instant.parse("2026-09-17T00:00:00Z")

    private fun event(
        lifecycle: ProcessLifecycle = ProcessLifecycle.START,
        flows: List<String> = listOf("Flow_1"),
        sequence: Int = 1,
        actorId: String? = "staff",
        processVersion: Int = 1,
    ) = ProcessEvent.record(
        "event",
        "stayflow",
        "hotel",
        "2.0",
        "process",
        processVersion,
        "case",
        sequence,
        "Task_Clean",
        "instance",
        lifecycle,
        flows,
        now.plusNanos(123_456_789),
        actorId,
        mapOf("request_id" to "request"),
        now,
    )

    private fun invalid(block: () -> Unit) =
        assertEquals(AnalyticFailureKind.INVALID_INPUT, assertThrows(AnalyticFailure::class.java) { block() }.kind)

    @Test fun `record queues the fact for immediate delivery at database precision`() {
        val event = event()
        assertTrue(event.pending)
        assertEquals(0, event.attemptCount)
        assertEquals(now, event.nextAttemptAt)
        assertEquals(now.plusNanos(123_456_000), event.occurredAt)
    }

    @Test fun `schema invariants are enforced before persistence`() {
        invalid { event(sequence = 0) }
        invalid { event(processVersion = 0) }
        invalid { event(actorId = " ") }
        invalid { event(lifecycle = ProcessLifecycle.ASSIGN) }
        invalid { event(flows = listOf("")) }
        invalid { event(flows = (0..ProcessEvent.MAX_INCOMING_FLOWS).map { "Flow_$it" }) }
        assertEquals(
            ProcessEvent.MAX_INCOMING_FLOWS,
            event(flows = (1..ProcessEvent.MAX_INCOMING_FLOWS).map { "Flow_$it" }).incomingFlowIds.size,
        )
        assertTrue(event(lifecycle = ProcessLifecycle.ASSIGN, flows = emptyList()).pending)
        invalid { ProcessLifecycle.parse("complete") }
        assertEquals(
            setOf(ProcessLifecycle.SCHEDULE, ProcessLifecycle.START, ProcessLifecycle.COMPLETE),
            ProcessLifecycle.entries.filter { it.carriesIncomingFlows }.toSet(),
        )
    }

    @Test fun `attempt claims backoff then delivery is terminal`() {
        val backoff = ProcessEventBackoff()
        val claimed = event().attempt(now, backoff)
        assertEquals(1, claimed.attemptCount)
        assertEquals(now.plusSeconds(10), claimed.nextAttemptAt)
        val sent = claimed.sent(now.plusSeconds(1))
        assertFalse(sent.pending)
        assertEquals(now.plusSeconds(1), sent.sentAt)
        assertEquals(AnalyticFailureKind.CONFLICT, assertThrows(AnalyticFailure::class.java) { sent.failed(now, null) }.kind)
        assertEquals(
            AnalyticFailureKind.CONFLICT,
            assertThrows(AnalyticFailure::class.java) { claimed.failed(now, null).attempt(now, backoff) }.kind,
        )
    }

    @Test fun `a failed delivery keeps a bounded reason`() {
        val claimed = event().attempt(now, ProcessEventBackoff())
        val failed = claimed.failed(now.plusSeconds(1), "HTTP 400 invalid_payload: lifecycle")
        assertEquals(now.plusSeconds(1), failed.failedAt)
        assertEquals("HTTP 400 invalid_payload: lifecycle", failed.failureReason)
        assertEquals(null, claimed.failed(now, null).failureReason)
        assertEquals(
            ProcessEvent.MAX_FAILURE_REASON,
            claimed.failed(now, "x".repeat(ProcessEvent.MAX_FAILURE_REASON)).failureReason?.length,
        )
        invalid { claimed.failed(now, "x".repeat(ProcessEvent.MAX_FAILURE_REASON + 1)) }
        invalid { claimed.failed(now, "") }
        assertEquals(null, claimed.sent(now).failureReason)
    }

    @Test fun `release gives back an unsent claim and is due again`() {
        val claimed = event().attempt(now, ProcessEventBackoff())
        val released = claimed.releaseAttempt(now.plusSeconds(1))
        assertEquals(0, released.attemptCount)
        assertEquals(now.plusSeconds(1), released.nextAttemptAt)
        assertEquals(AnalyticFailureKind.CONFLICT, assertThrows(AnalyticFailure::class.java) { released.releaseAttempt(now) }.kind)
        assertEquals(AnalyticFailureKind.CONFLICT, assertThrows(AnalyticFailure::class.java) { claimed.sent(now).releaseAttempt(now) }.kind)
    }

    @Test fun `backoff doubles from ten seconds and caps at five minutes`() {
        val backoff = ProcessEventBackoff()
        assertEquals(listOf(10L, 20L, 40L, 80L, 160L, 300L, 300L), (1..7).map { backoff.delayAfter(it).seconds })
        assertEquals(Duration.ofMinutes(5), backoff.delayAfter(Int.MAX_VALUE))
    }
}
