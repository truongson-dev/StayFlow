package com.diid.stayflow.analytic.application

import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishOutcome
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishResult
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublisher
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventRejections
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventWakeup
import com.diid.stayflow.analytic.application.result.DispatchProcessEventsResult
import com.diid.stayflow.analytic.application.service.DispatchProcessEventsService
import com.diid.stayflow.analytic.application.service.ProcessEventRecorder
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class ProcessEventServicesTest {
    private val clock = MutableClock()
    private val work =
        object : AnalyticUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val repository = InMemoryRepository()
    private var wakeups = 0
    private val wakeup = ProcessEventWakeup { wakeups++ }
    private val record = recorder()
    private val reported = mutableListOf<Pair<String, Long>>()
    private val rejections = ProcessEventRejections { event, failed -> reported += event.eventId to failed }

    private fun recorder(schemaVersion: String = "0.1") = ProcessEventRecorder(repository, wakeup, clock, "stayflow", schemaVersion)

    @Test fun `task-linked steps inherit the existing SLA while explicit process thresholds win and stay frozen`() {
        var taskDefault = 90_000L
        val thresholds =
            object : com.diid.stayflow.analytic.application.port.outbound.AnalyticProcessThresholds {
                override fun read(
                    accommodationId: String,
                    processId: String,
                    processVersion: Int,
                ) = mapOf("Task_Custom" to 30_000L)

                override fun taskProcessingDefault(accommodationId: String) = taskDefault
            }
        val recorder = ProcessEventRecorder(repository, wakeup, clock, "stayflow", "0.1", thresholds = thresholds)
        for ((element, task) in listOf("Task_Custom" to true, "Task_Default" to true, "Task_Unlinked" to false)) {
            recorder.record("hotel", "process", 1, element, clock.instant()) {
                listOf(draft(element).copy(attributes = if (task) mapOf("task_id" to "task") else emptyMap()))
            }
        }
        assertEquals(30_000L, repository.caseEvents("process", "Task_Custom").single().attributes["processing_threshold_ms"])
        assertEquals(90_000L, repository.caseEvents("process", "Task_Default").single().attributes["processing_threshold_ms"])
        assertEquals(null, repository.caseEvents("process", "Task_Unlinked").single().attributes["processing_threshold_ms"])
        taskDefault = 120_000L
        assertEquals(90_000L, repository.caseEvents("process", "Task_Default").single().attributes["processing_threshold_ms"])
    }

    private fun draft(elementId: String = "Task_Clean") =
        ProcessEventDraft(elementId, "$elementId-instance", ProcessLifecycle.START, listOf("Flow_1"), "staff")

    /** Queues one pending event whose ID is also its case, so dispatch tests address rows by name. */
    private fun queue(eventId: String) =
        repository.insert(
            ProcessEvent.record(
                eventId,
                "stayflow",
                "hotel",
                "0.1",
                "process",
                1,
                eventId,
                1,
                "Task_Clean",
                "instance",
                ProcessLifecycle.START,
                listOf("Flow_1"),
                clock.now,
                "staff",
                emptyMap(),
                clock.now,
            ),
        )

    private fun dispatcher(
        publisher: ProcessEventPublisher,
        concurrency: Int = 1,
        sender: Executor = Executor(Runnable::run),
    ) = DispatchProcessEventsService(repository, work, publisher, rejections, clock, sender, concurrency)

    @Test fun `recorder appends gap free sequences per case with analytic owned event ids`() {
        record.record("hotel", "process", 1, "case", clock.now) { history ->
            assertEquals(emptyList<ProcessEvent>(), history)
            listOf(draft("A"), draft("B"))
        }
        record.record("hotel", "process", 1, "other", clock.now) { listOf(draft()) }
        record.record("hotel", "process", 1, "case", clock.now) { history ->
            assertEquals(listOf("A", "B"), history.map { it.elementId })
            listOf(draft("C"))
        }
        record.record("hotel", "process", 1, "case", clock.now) { emptyList() }
        assertEquals(
            listOf(1, 2, 3),
            repository.rows.values
                .filter { it.caseId == "case" }
                .map { it.sequence },
        )
        assertEquals(
            4,
            repository.rows.keys
                .toSet()
                .size,
        )
        assertTrue(repository.rows.keys.all { java.util.UUID.fromString(it) != null })
        assertEquals(listOf("process:case", "process:other", "process:case", "process:case"), repository.locks)
        assertEquals(3, wakeups)
        assertTrue(repository.rows.values.all { it.clientSource == "stayflow" && it.schemaVersion == "0.1" && it.processVersion == 1 })
    }

    @Test fun `recorder rejects a missing contract version and invalid drafts`() {
        assertEquals(
            AnalyticFailureKind.UNAVAILABLE,
            assertThrows(AnalyticFailure::class.java) {
                recorder(schemaVersion = "").record("hotel", "process", 1, "case", clock.now) { listOf(draft()) }
            }.kind,
        )
        assertEquals(
            AnalyticFailureKind.INVALID_INPUT,
            assertThrows(AnalyticFailure::class.java) {
                record.record("hotel", "process", 0, "case", clock.now) { listOf(draft()) }
            }.kind,
        )
        assertEquals(0, wakeups)
    }

    @Test fun `recorder back-dates drafts in order and leaves undated drafts at the call time`() {
        val opened = clock.now.minusSeconds(600)
        record.record("hotel", "process", 1, "case", clock.now) {
            listOf(
                draft("A").copy(occurredAt = opened),
                draft("B").copy(occurredAt = opened.plusNanos(1_500)),
                draft("C").copy(occurredAt = clock.now),
                draft("D"),
            )
        }
        assertEquals(
            listOf(opened, opened.plusNanos(1_000), clock.now, clock.now),
            repository.rows.values.map { it.occurredAt },
        )
        // A call-level time is the caller's own and stays unchecked, as before back-dating existed.
        record.record("hotel", "process", 1, "case", clock.now.plusSeconds(60)) { listOf(draft("E")) }
        assertEquals(
            clock.now.plusSeconds(60),
            repository.rows.values
                .last()
                .occurredAt,
        )
    }

    @Test fun `recorder refuses a back-dated draft in the future or before an earlier event and records nothing`() {
        record.record("hotel", "process", 1, "case", clock.now.minusSeconds(60)) { listOf(draft("A")) }
        val failures =
            listOf(
                listOf(draft("B").copy(occurredAt = clock.now.plusMillis(1))) to "ANALYTIC_EVENT_IN_FUTURE",
                listOf(draft("B").copy(occurredAt = clock.now.minusSeconds(61))) to "ANALYTIC_EVENT_OUT_OF_ORDER",
                listOf(
                    draft("B").copy(occurredAt = clock.now),
                    draft("C").copy(occurredAt = clock.now.minusSeconds(1)),
                ) to "ANALYTIC_EVENT_OUT_OF_ORDER",
                listOf(draft("B"), draft("C").copy(occurredAt = clock.now.minusSeconds(1))) to "ANALYTIC_EVENT_OUT_OF_ORDER",
            )
        failures.forEach { (drafts, code) ->
            val failure =
                assertThrows(AnalyticFailure::class.java) {
                    record.record("hotel", "process", 1, "case", clock.now) { drafts }
                }
            assertEquals(AnalyticFailureKind.INVALID_INPUT, failure.kind)
            assertEquals(code, failure.code)
        }
        assertEquals(listOf("A"), repository.rows.values.map { it.elementId })
        assertEquals(1, wakeups)
    }

    @Test fun `dispatch completes accepted and duplicate, fails rejected and backs off retryable`() {
        listOf("accepted", "duplicate", "rejected", "retryable").forEach(::queue)
        val outcomes =
            mapOf(
                "accepted" to ProcessEventPublishResult(ProcessEventPublishOutcome.ACCEPTED),
                "duplicate" to ProcessEventPublishResult(ProcessEventPublishOutcome.DUPLICATE),
                "rejected" to ProcessEventPublishResult(ProcessEventPublishOutcome.REJECTED, "HTTP 400 invalid_payload: bad lifecycle"),
                "retryable" to ProcessEventPublishResult(ProcessEventPublishOutcome.RETRYABLE),
            )
        val published = mutableListOf<String>()
        val dispatch =
            dispatcher(
                ProcessEventPublisher {
                    published += it.eventId
                    outcomes.getValue(it.eventId)
                },
            )
        assertEquals(DispatchProcessEventsResult(clock.now.plusSeconds(10), false), dispatch.execute())
        assertEquals(outcomes.keys, published.toSet())
        assertEquals(clock.now, repository.rows.getValue("accepted").sentAt)
        assertEquals(clock.now, repository.rows.getValue("duplicate").sentAt)
        assertEquals(clock.now, repository.rows.getValue("rejected").failedAt)
        assertEquals("HTTP 400 invalid_payload: bad lifecycle", repository.rows.getValue("rejected").failureReason)
        assertEquals(listOf("rejected" to 1L), reported)
        val retryable = repository.rows.getValue("retryable")
        assertTrue(retryable.pending)
        assertEquals(1, retryable.attemptCount)
        assertEquals(clock.now.plusSeconds(10), retryable.nextAttemptAt)

        published.clear()
        clock.now = clock.now.plusSeconds(9)
        dispatch.execute()
        assertEquals(emptyList<String>(), published)
        clock.now = clock.now.plusSeconds(1)
        assertEquals(DispatchProcessEventsResult(clock.now.plusSeconds(20), false), dispatch.execute())
        assertEquals(listOf("retryable"), published)
        assertEquals(clock.now.plusSeconds(20), repository.rows.getValue("retryable").nextAttemptAt)
    }

    @Test fun `empty queue has no next attempt`() {
        assertEquals(
            DispatchProcessEventsResult(null, false),
            dispatcher(ProcessEventPublisher { error("not called") }).execute(),
        )
    }

    @Test fun `unavailable diflow stops the batch, keeps every event queued and releases unsent claims`() {
        listOf("a", "b", "c").forEach(::queue)
        val published = mutableListOf<String>()
        val result =
            dispatcher(
                ProcessEventPublisher {
                    published += it.eventId
                    error("connection refused")
                },
            ).execute()
        assertEquals(DispatchProcessEventsResult(clock.now.plusSeconds(10), true), result)
        assertEquals(listOf("a"), published)
        assertTrue(repository.rows.values.all { it.pending })
        assertEquals(mapOf("a" to 1, "b" to 0, "c" to 0), repository.rows.mapValues { it.value.attemptCount })
        assertEquals(clock.now, repository.rows.getValue("b").nextAttemptAt)
    }

    @Test fun `dispatch publishes a batch over parallel lanes`() {
        (1..12).forEach { queue("e$it") }
        val started = CountDownLatch(4)
        val pool = Executors.newFixedThreadPool(4)
        try {
            // Each call waits until four lanes are in flight, so a serial dispatcher would time out.
            val result =
                dispatcher(
                    ProcessEventPublisher {
                        started.countDown()
                        assertTrue(started.await(5, TimeUnit.SECONDS))
                        ProcessEventPublishResult(ProcessEventPublishOutcome.ACCEPTED)
                    },
                    concurrency = 4,
                    sender = pool,
                ).execute()
            assertEquals(DispatchProcessEventsResult(null, false), result)
        } finally {
            pool.shutdownNow()
        }
        assertTrue(repository.rows.values.all { it.sentAt == clock.now && it.attemptCount == 1 })
        assertEquals(emptyList<Pair<String, Long>>(), reported)
    }

    @Test fun `every rejection is reported after settlement with the failed backlog`() {
        val dispatch =
            dispatcher(
                ProcessEventPublisher {
                    if (it.eventId == "c") {
                        ProcessEventPublishResult(ProcessEventPublishOutcome.ACCEPTED)
                    } else {
                        ProcessEventPublishResult(ProcessEventPublishOutcome.REJECTED, "HTTP 409 conflict: ${it.eventId}")
                    }
                },
            )
        queue("earlier")
        dispatch.execute()
        assertEquals(listOf("earlier" to 1L), reported)
        reported.clear()
        listOf("a", "b", "c").forEach(::queue)
        dispatch.execute()
        // The backlog counts the rows failed before this run too.
        assertEquals(setOf("a" to 3L, "b" to 3L), reported.toSet())
        assertEquals("HTTP 409 conflict: b", repository.rows.getValue("b").failureReason)
        assertEquals(null, repository.rows.getValue("c").failureReason)
    }

    @Test fun `late rejection cannot overwrite a newer dispatch lease`() {
        queue("late")
        val dispatch =
            dispatcher(
                ProcessEventPublisher {
                    val current = repository.rows.getValue("late")
                    repository.rows["late"] =
                        current.attempt(
                            clock.now.plusSeconds(60),
                            com.diid.stayflow.analytic.domain.service
                                .ProcessEventBackoff(),
                        )
                    ProcessEventPublishResult(ProcessEventPublishOutcome.REJECTED, "Old lease response")
                },
            )
        dispatch.execute()
        val pending = repository.rows.getValue("late")
        assertTrue(pending.pending)
        assertEquals(2, pending.attemptCount)
        assertEquals(null, pending.failureReason)
        assertTrue(reported.isEmpty())
    }

    private class InMemoryRepository : ProcessEventRepository {
        override fun lockForRecovery(
            accommodationId: String,
            eventId: String,
        ) = rows[eventId]?.takeIf {
            it.accommodationId ==
                accommodationId
        }

        override fun failedEvents(
            accommodationId: String,
            afterEventId: String?,
            limit: Int,
        ) = rows.values
            .filter {
                it.accommodationId == accommodationId && it.failedAt != null &&
                    (afterEventId == null || it.eventId > afterEventId)
            }.sortedBy { it.eventId }
            .take(limit)

        val rows = linkedMapOf<String, ProcessEvent>()
        val locks = mutableListOf<String>()

        override fun lockCase(
            processId: String,
            caseId: String,
        ) {
            locks += "$processId:$caseId"
        }

        override fun caseVersion(
            processId: String,
            caseId: String,
        ) = caseEvents(processId, caseId).firstOrNull()?.processVersion

        override fun caseEvents(
            processId: String,
            caseId: String,
        ) = rows.values.filter { it.processId == processId && it.caseId == caseId }.sortedBy { it.sequence }

        override fun insert(event: ProcessEvent) {
            check(rows.putIfAbsent(event.eventId, event) == null)
        }

        override fun lastOfCases(
            processId: String,
            elementId: String,
            lifecycle: ProcessLifecycle,
            since: Instant,
            limit: Int,
        ): List<ProcessEvent> = error("Unused")

        override fun lockDue(
            now: Instant,
            limit: Int,
        ) = rows.values
            .filter { it.pending && it.nextAttemptAt <= now }
            .sortedWith(compareBy({ it.nextAttemptAt }, { it.eventId }))
            .take(limit)

        override fun lockPending(eventIds: Collection<String>) = eventIds.mapNotNull { rows[it] }.filter { it.pending }

        override fun nextAttemptAt() = rows.values.filter { it.pending }.minOfOrNull { it.nextAttemptAt }

        @Synchronized override fun updateDeliveries(events: Collection<ProcessEvent>) {
            events.forEach { rows[it.eventId] = it }
        }

        override fun failedCount() = rows.values.count { it.failedAt != null }.toLong()
    }

    class MutableClock : Clock() {
        var now: Instant = Instant.parse("2026-09-17T00:00:00Z")

        override fun instant() = now

        override fun getZone(): ZoneId = ZoneOffset.UTC

        override fun withZone(zone: ZoneId) = this
    }
}
