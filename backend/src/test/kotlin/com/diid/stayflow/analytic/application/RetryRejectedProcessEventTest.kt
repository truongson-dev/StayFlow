package com.diid.stayflow.analytic.application

import com.diid.stayflow.analytic.application.command.RetryRejectedProcessEventCommand
import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventWakeup
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.RetryRejectedProcessEventService
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventRetry
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRetryRepository
import com.diid.stayflow.analytic.domain.service.ProcessEventBackoff
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.anyCollection
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.verifyNoMoreInteractions
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class RetryRejectedProcessEventTest {
    private val now = Instant.parse("2026-10-10T00:00:00Z")
    private val events = mock(ProcessEventRepository::class.java)
    private val audits = mutableListOf<ProcessEventRetry>()
    private var wakeups = 0
    private var permitted = true
    private val work =
        object : AnalyticUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val retries =
        object : ProcessEventRetryRepository {
            override fun exists(
                eventId: String,
                failedAt: Instant,
            ) = audits.any { it.eventId == eventId && it.failedAt == failedAt }

            override fun append(retry: ProcessEventRetry) {
                audits += retry
            }
        }
    private val service =
        RetryRejectedProcessEventService(
            AnalyticIdentity { AnalyticActor("OWNER", "owner", null) },
            AnalyticAuthorization { _, scope, permission ->
                assertEquals("hotel", scope)
                assertEquals("analytic.process.replay", permission)
                if (!permitted) throw AnalyticFailure("ANALYTIC_FORBIDDEN", AnalyticFailureKind.FORBIDDEN, "Denied")
            },
            work,
            events,
            retries,
            Clock.fixed(now, ZoneOffset.UTC),
            ProcessEventWakeup { wakeups++ },
            AnalyticBoundary(),
        )

    private fun rejected(): ProcessEvent =
        ProcessEvent
            .record(
                "event",
                "stayflow",
                "hotel",
                "0.1",
                "process",
                1,
                "case",
                1,
                "task",
                "instance",
                ProcessLifecycle.START,
                emptyList(),
                now.minusSeconds(30),
                "staff",
                mapOf("task_id" to "task"),
                now.minusSeconds(30),
            ).attempt(now.minusSeconds(20), ProcessEventBackoff())
            .failed(now.minusSeconds(10), "Mapping unavailable")

    private fun command(
        at: Instant = now.minusSeconds(10),
        reason: String = "Receiver mapping repaired",
    ) = RetryRejectedProcessEventCommand("hotel", "event", at, reason)

    @Test fun `retry keeps execution facts and event identity and audits once for repeated requests`() {
        val original = rejected()
        `when`(events.lockForRecovery("hotel", "event")).thenReturn(original)
        service.execute(command())
        service.execute(command())
        assertEquals(1, audits.size)
        assertEquals("Mapping unavailable", audits.single().failureReason)
        assertEquals("owner", audits.single().actorId)
        assertEquals(1, wakeups)
        val pending = original.retryRejected(requireNotNull(original.failedAt), now)
        assertTrue(pending.pending)
        assertEquals(original.eventId, pending.eventId)
        assertEquals(original.occurredAt, pending.occurredAt)
        assertEquals(original.attributes, pending.attributes)
        assertEquals(original.sequence, pending.sequence)
        assertEquals(original.attemptCount, pending.attemptCount)
        verify(events, times(1)).updateDeliveries(anyCollection())
    }

    @Test fun `stale rejection and invalid reason cannot reopen delivery`() {
        `when`(events.lockForRecovery("hotel", "event")).thenReturn(rejected())
        assertThrows(AnalyticOperationException::class.java) { service.execute(command(now.minusSeconds(11))) }
        assertThrows(AnalyticOperationException::class.java) { service.execute(command(reason = " ")) }
        assertTrue(audits.isEmpty())
        verify(events, never()).updateDeliveries(anyCollection())
        assertEquals(0, wakeups)
    }

    @Test fun `permission is checked before looking up the event`() {
        permitted = false
        assertThrows(AnalyticOperationException::class.java) { service.execute(command()) }
        verifyNoInteractions(events)
    }

    @Test fun `missing scoped event does not consult another accommodation or record a retry`() {
        assertThrows(AnalyticOperationException::class.java) { service.execute(command()) }
        assertTrue(audits.isEmpty())
        verify(events).lockForRecovery("hotel", "event")
        verifyNoMoreInteractions(events)
    }
}
