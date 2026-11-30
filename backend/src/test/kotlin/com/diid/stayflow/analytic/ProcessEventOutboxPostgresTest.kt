package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.adapter.inbound.scheduling.PostgresProcessEventListener
import com.diid.stayflow.analytic.adapter.inbound.scheduling.ProcessEventDispatchTrigger
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRetryRepository
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessStepLifecycleSource
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessWorkforceSource
import com.diid.stayflow.analytic.adapter.outbound.persistence.PostgresProcessEventWakeup
import com.diid.stayflow.analytic.adapter.outbound.transaction.SpringAnalyticUnitOfWork
import com.diid.stayflow.analytic.application.command.RetryRejectedProcessEventCommand
import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishOutcome
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishResult
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublisher
import com.diid.stayflow.analytic.application.port.outbound.ProcessStepFacts
import com.diid.stayflow.analytic.application.port.outbound.ProcessStepKey
import com.diid.stayflow.analytic.application.port.outbound.StaffCompletionWindow
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.DispatchProcessEventsService
import com.diid.stayflow.analytic.application.service.ProcessEventRecorder
import com.diid.stayflow.analytic.application.service.RetryRejectedProcessEventService
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProcess
import com.diid.stayflow.analytic.domain.model.ProcessActivity
import com.diid.stayflow.analytic.domain.model.ProcessCase
import com.diid.stayflow.analytic.domain.model.ProcessCaseStep
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import com.diid.stayflow.analytic.domain.service.ProcessEventBackoff
import com.diid.stayflow.authentication.LoginIdentityFixture
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class ProcessEventOutboxPostgresTest {
    private val now = Instant.parse("2026-09-17T00:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private lateinit var jdbc: JdbcTemplate
    private lateinit var work: SpringAnalyticUnitOfWork
    private lateinit var repository: JdbcProcessEventRepository
    private lateinit var record: ProcessEventRecorder
    private lateinit var source: DriverManagerDataSource

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val scoped =
            url + (if (url.contains('?')) "&" else "?") + "currentSchema=analytic_outbox_test"
        source = DriverManagerDataSource(scoped, System.getenv("AUTH_TEST_DATABASE_USERNAME"), System.getenv("AUTH_TEST_DATABASE_PASSWORD"))
        Flyway
            .configure()
            .dataSource(source)
            .schemas("analytic_outbox_test")
            .defaultSchema("analytic_outbox_test")
            .load()
            .migrate()
        jdbc = JdbcTemplate(source)
        work = SpringAnalyticUnitOfWork(DataSourceTransactionManager(source))
        repository = JdbcProcessEventRepository(jdbc, jacksonObjectMapper())
        jdbc.execute("truncate diflow_outbox,accommodations,accommodation_owner cascade")
        jdbc.update(
            "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at," +
                "updated_at) values('owner',?,?,'Owner',true,now(),now())",
            "analytic@example.test",
            LoginIdentityFixture.forEmail(jdbc, "analytic@example.test", "x"),
        )
        jdbc.update(
            "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                "values('hotel','owner','Hotel','AN','hotel','active','EXTERNAL',now(),now())",
        )
        record = recorder(clock)
    }

    private fun recorder(clock: Clock) =
        ProcessEventRecorder(repository, PostgresProcessEventWakeup(jdbc, "diflow_outbox"), clock, "stayflow", "0.1")

    /** Records one event of the seeded process in its own case, or in [caseId] when given; returns its event ID. */
    private fun record(
        elementId: String,
        caseId: String = elementId,
        lifecycle: ProcessLifecycle = ProcessLifecycle.START,
        flows: List<String> = listOf("Flow_1"),
        recorder: ProcessEventRecorder = record,
    ): String {
        recorder.record("hotel", GuestServiceRequestProcess.ID, 1, caseId, now.minusSeconds(5)) {
            listOf(
                ProcessEventDraft(
                    elementId,
                    "$elementId-instance",
                    lifecycle,
                    flows,
                    "staff",
                    mapOf(
                        "request_id" to "request",
                        "nested" to mapOf("count" to 2),
                    ),
                ),
            )
        }
        return jdbc.queryForObject(
            "select event_id from diflow_outbox where case_id=? order by sequence desc limit 1",
            String::class.java,
            caseId,
        )!!
    }

    private fun rejectedEvent(): ProcessEvent =
        work.execute {
            val id = record("Task_Rejected")
            val event =
                requireNotNull(repository.lockForRecovery("hotel", id))
                    .attempt(now, ProcessEventBackoff())
                    .failed(now, "Unknown receiver mapping")
            repository.updateDeliveries(listOf(event))
            event
        }

    private fun recovery(events: ProcessEventRepository = repository) =
        RetryRejectedProcessEventService(
            AnalyticIdentity { AnalyticActor("OWNER", "owner", null) },
            AnalyticAuthorization { _, _, permission ->
                assertEquals("analytic.process.replay", permission)
            },
            work,
            events,
            JdbcProcessEventRetryRepository(jdbc),
            clock,
            PostgresProcessEventWakeup(jdbc, "diflow_outbox"),
            AnalyticBoundary(),
        )

    @Test fun `concurrent recovery queues one unchanged event and one operator audit`() {
        val original = rejectedEvent()
        val retry = recovery()
        val command =
            RetryRejectedProcessEventCommand(
                "hotel",
                original.eventId,
                requireNotNull(original.failedAt),
                "Installed missing process mapping",
            )
        val workers = Executors.newFixedThreadPool(4)
        try {
            val futures = (1..4).map { workers.submit(Callable { retry.execute(command) }) }
            futures.forEach { it.get(10, TimeUnit.SECONDS) }
        } finally {
            workers.shutdownNow()
        }
        val current = repository.caseEvents(original.processId, original.caseId).single()
        assertEquals(original.eventId, current.eventId)
        assertEquals(original.attributes, current.attributes)
        assertEquals(original.occurredAt, current.occurredAt)
        assertEquals(original.sequence, current.sequence)
        assertEquals(original.attemptCount, current.attemptCount)
        assertNull(current.failedAt)
        assertNull(current.failureReason)
        assertEquals(now, current.nextAttemptAt)
        assertEquals(1, jdbc.queryForObject("select count(*) from diflow_event_retries", Int::class.java))
        assertEquals("Unknown receiver mapping", jdbc.queryForObject("select failure_reason from diflow_event_retries", String::class.java))
        assertEquals("owner", jdbc.queryForObject("select actor_id from diflow_event_retries", String::class.java))
    }

    @Test fun `late recovery failure rolls back delivery and audit together`() {
        val original = rejectedEvent()
        val failing =
            object : ProcessEventRepository by repository {
                override fun updateDeliveries(events: Collection<ProcessEvent>) {
                    repository.updateDeliveries(events)
                    error("Injected failure after delivery update")
                }
            }
        assertThrows(IllegalStateException::class.java) {
            recovery(failing).execute(
                RetryRejectedProcessEventCommand(
                    "hotel",
                    original.eventId,
                    requireNotNull(original.failedAt),
                    "Mapping repaired",
                ),
            )
        }
        val current = repository.caseEvents(original.processId, original.caseId).single()
        assertEquals(original.failedAt, current.failedAt)
        assertEquals(original.failureReason, current.failureReason)
        assertEquals(0, jdbc.queryForObject("select count(*) from diflow_event_retries", Int::class.java))
    }

    @Test fun `recovery list and retry cannot cross accommodation scope`() {
        val original = rejectedEvent()
        assertEquals(emptyList<ProcessEvent>(), repository.failedEvents("foreign", null, 50))
        assertEquals(listOf(original.eventId), repository.failedEvents("hotel", null, 1).map { it.eventId })
        assertEquals(emptyList<ProcessEvent>(), repository.failedEvents("hotel", original.eventId, 1))
        assertThrows(AnalyticOperationException::class.java) {
            recovery().execute(
                RetryRejectedProcessEventCommand(
                    "foreign",
                    original.eventId,
                    requireNotNull(original.failedAt),
                    "Mapping repaired",
                ),
            )
        }
        assertEquals(0, jdbc.queryForObject("select count(*) from diflow_event_retries", Int::class.java))
    }

    private fun count() = jdbc.queryForObject("select count(*) from diflow_outbox", Int::class.java)

    @Test fun `event commits and rolls back with the business transaction and round trips`() {
        assertThrows(IllegalStateException::class.java) {
            work.execute {
                record("Task_RolledBack")
                error("business write failed")
            }
        }
        assertEquals(0, count())
        val eventId = work.execute { record("Task_Clean") }
        assertEquals(1, count())
        val stored = repository.caseEvents(GuestServiceRequestProcess.ID, "Task_Clean").single()
        assertEquals(eventId, stored.eventId)
        assertEquals(1, stored.processVersion)
        assertEquals(listOf("Flow_1"), stored.incomingFlowIds)
        assertEquals(now.minusSeconds(5), stored.occurredAt)
        assertEquals(mapOf("request_id" to "request", "nested" to mapOf("count" to 2)), stored.attributes)
        assertEquals(now, stored.nextAttemptAt)
    }

    @Test fun `lifecycle snapshots separate parallel activities repeated visits hotels and future events`() {
        fun append(
            element: String,
            instance: String,
            lifecycle: ProcessLifecycle,
            attributes: Map<String, Any?> = emptyMap(),
        ) = work.execute {
            record.record("hotel", GuestServiceRequestProcess.ID, 1, "case", now) {
                listOf(ProcessEventDraft(element, instance, lifecycle, emptyList(), null, attributes))
            }
        }
        append("Task_A", "first", ProcessLifecycle.START, mapOf("task_id" to "task-first", "assignee_id" to null))
        append("Task_B", "parallel", ProcessLifecycle.START)
        append("Task_A", "first", ProcessLifecycle.SUSPEND)
        append("Task_A", "first", ProcessLifecycle.RESUME)
        append("Task_A", "first", ProcessLifecycle.COMPLETE)
        append("Task_A", "second", ProcessLifecycle.START)
        append("Task_A", "second", ProcessLifecycle.SUSPEND)
        val source = JdbcProcessStepLifecycleSource(jdbc)

        fun read(
            last: Long,
            entry: Long = 1,
            hotel: String = "hotel",
        ): Map<ProcessStepKey, ProcessStepFacts> =
            source.read(
                GuestServiceRequestProcess.ID,
                hotel,
                ProcessActivity(
                    emptyMap(),
                    listOf(
                        ProcessCase(
                            "case",
                            "RUNNING",
                            last,
                            listOf(
                                ProcessCaseStep("Task_A", entry, emptyList(), "ACTIVE", now.toString()),
                                ProcessCaseStep("Task_B", 2, emptyList(), "ACTIVE", now.toString()),
                            ),
                        ),
                    ),
                ),
            )
        val first = ProcessStepKey("case", 1)
        val parallel = ProcessStepKey("case", 2)
        assertEquals(ProcessLifecycle.SUSPEND, read(3)[first]?.lifecycle)
        assertEquals("first", read(3)[first]?.instanceId)
        assertEquals(ProcessLifecycle.START, read(3)[parallel]?.lifecycle)
        assertEquals("task-first", read(3)[first]?.taskId)
        assertEquals(true, read(3)[first]?.assignmentKnown)
        assertNull(read(3)[first]?.assigneeId) // explicit null assignment survives lifecycle events without assignment fields
        assertEquals(false, read(3)[parallel]?.assignmentKnown) // no explicit assignment evidence is unknown
        assertEquals(ProcessLifecycle.RESUME, read(4)[first]?.lifecycle)
        assertEquals(ProcessLifecycle.COMPLETE, read(7)[first]?.lifecycle)
        assertEquals(now, read(7)[first]?.leftAt)
        assertEquals(ProcessLifecycle.SUSPEND, read(7, 6)[ProcessStepKey("case", 6)]?.lifecycle)
        assertEquals(emptyMap<ProcessStepKey, ProcessStepFacts>(), read(7, hotel = "other"))
        append("Task_A", "task-only", ProcessLifecycle.START, mapOf("task_id" to "task-only"))
        assertEquals(false, read(8, 8)[ProcessStepKey("case", 8)]?.assignmentKnown)
    }

    @Test fun `live processing clock excludes pauses and preserves the START threshold at a bounded snapshot`() {
        val start = now.minusSeconds(60)

        fun append(
            lifecycle: ProcessLifecycle,
            seconds: Long,
            attributes: Map<String, Any?> = emptyMap(),
        ) = work.execute {
            record.record("hotel", GuestServiceRequestProcess.ID, 1, "clock-case", start.plusSeconds(seconds)) {
                listOf(ProcessEventDraft("Task_A", "clock-instance", lifecycle, emptyList(), null, attributes, start.plusSeconds(seconds)))
            }
        }
        append(ProcessLifecycle.START, 0, mapOf("processing_threshold_ms" to 90_000))
        append(ProcessLifecycle.REASSIGN, 5, mapOf("assignee_id" to "staff"))
        append(ProcessLifecycle.SUSPEND, 10)
        append(ProcessLifecycle.RESUME, 30)
        append(ProcessLifecycle.OBSERVE, 40, mapOf("observation_name" to "inspection"))
        append(ProcessLifecycle.COMPLETE, 60, mapOf("processing_threshold_ms" to 10_000))

        fun read(last: Long) =
            JdbcProcessStepLifecycleSource(jdbc)
                .read(
                    GuestServiceRequestProcess.ID,
                    "hotel",
                    ProcessActivity(
                        emptyMap(),
                        listOf(
                            ProcessCase(
                                "clock-case",
                                "RUNNING",
                                last,
                                listOf(
                                    ProcessCaseStep("Task_A", 1, emptyList(), "ACTIVE", start.toString()),
                                ),
                            ),
                        ),
                    ),
                ).getValue(ProcessStepKey("clock-case", 1))
        assertEquals(10.0, read(3).processingElapsedSeconds)
        assertEquals(40.0, read(6).processingElapsedSeconds)
        assertEquals(90.0, read(6).processingThresholdSeconds)
    }

    @Test fun `workforce report counts distinct real task completions within each staff window`() {
        fun completed(
            caseId: String,
            taskId: String,
            staffId: String,
            at: Instant,
            demo: Boolean = false,
        ) {
            work.execute {
                record.record("hotel", GuestServiceRequestProcess.ID, 1, caseId, at) {
                    listOf(
                        ProcessEventDraft(
                            "Task_PerformService",
                            "$caseId-instance",
                            ProcessLifecycle.COMPLETE,
                            emptyList(),
                            staffId,
                            mapOf("task_id" to taskId, "assignee_id" to staffId, "demo" to demo),
                            at,
                        ),
                    )
                }
            }
        }
        repeat(12) { completed("work-$it", "task-$it", "alice", now.minusSeconds(60)) }
        completed("duplicate-work", "task-0", "alice", now.minusSeconds(30))
        completed("demo-work", "demo-task", "alice", now.minusSeconds(20), true)
        completed("other-staff-work", "bob-task", "bob", now.minusSeconds(10))
        completed("outside-work", "old-task", "alice", now.minusSeconds(7200))

        val facts =
            JdbcProcessWorkforceSource(jdbc).read(
                "hotel",
                GuestServiceRequestProcess.ID,
                1,
                listOf(StaffCompletionWindow("alice", now.minusSeconds(3600))),
                now,
            )
        assertEquals(12, facts.size)
        assertEquals(12, facts.count { it.staffId == "alice" })
        assertEquals(12, facts.map { it.work.taskId }.toSet().size)
        assertEquals(
            0,
            JdbcProcessWorkforceSource(jdbc)
                .read(
                    "other-hotel",
                    GuestServiceRequestProcess.ID,
                    1,
                    listOf(StaffCompletionWindow("alice", now.minusSeconds(3600))),
                    now,
                ).size,
        )
    }

    @Test fun `concurrent writers receive a gap free sequence per case`() {
        val pool = Executors.newFixedThreadPool(8)
        try {
            pool.invokeAll((1..40).map { Callable { work.execute { record("Task_$it", caseId = "case") } } }).map { it.get() }
        } finally {
            pool.shutdownNow()
        }
        assertEquals((1..40).toList(), jdbc.queryForList("select sequence from diflow_outbox order by sequence", Int::class.java))
    }

    @Test fun `events must reference a recorded process definition version`() {
        assertThrows(org.springframework.dao.DataIntegrityViolationException::class.java) {
            ProcessEventRecorder(repository, {}, clock, "stayflow", "0.1").record("hotel", GuestServiceRequestProcess.ID, 99, "case", now) {
                listOf(ProcessEventDraft("Task_Clean", "instance", ProcessLifecycle.START, listOf("Flow_1"), null))
            }
        }
    }

    @Test fun `dispatch persists sent, failed and retry delivery columns`() {
        val sent = record("Sent")
        val failed = record("Failed")
        val retry = record("Retry", lifecycle = ProcessLifecycle.ASSIGN, flows = emptyList())
        val outcomes =
            mapOf(
                sent to ProcessEventPublishResult(ProcessEventPublishOutcome.ACCEPTED),
                failed to ProcessEventPublishResult(ProcessEventPublishOutcome.REJECTED, "HTTP 400 invalid_payload: lifecycle"),
                retry to ProcessEventPublishResult(ProcessEventPublishOutcome.RETRYABLE),
            )
        val reported = mutableListOf<Pair<String, Long>>()
        DispatchProcessEventsService(
            repository,
            work,
            ProcessEventPublisher { outcomes.getValue(it.eventId) },
            { event, failedEvents -> reported += event.eventId to failedEvents },
            clock,
            Runnable::run,
            2,
        ).execute()
        val rows =
            jdbc
                .queryForList(
                    "select event_id,attempt_count,next_attempt_at,sent_at is not null sent,failed_at is " +
                        "not null failed,failure_reason from diflow_outbox",
                ).associateBy { it["event_id"] }
        assertEquals(true, rows.getValue(sent)["sent"])
        assertEquals(true, rows.getValue(failed)["failed"])
        assertEquals("HTTP 400 invalid_payload: lifecycle", rows.getValue(failed)["failure_reason"])
        assertEquals(null, rows.getValue(sent)["failure_reason"])
        assertEquals(listOf(failed to 1L), reported)
        assertEquals(1L, repository.failedCount())
        // The reason round trips and belongs to a failed delivery only.
        assertEquals(
            "HTTP 400 invalid_payload: lifecycle",
            repository.caseEvents(GuestServiceRequestProcess.ID, "Failed").single().failureReason,
        )
        assertThrows(Exception::class.java) { jdbc.update("update diflow_outbox set failure_reason='x' where event_id=?", sent) }
        assertThrows(Exception::class.java) { jdbc.update("update diflow_outbox set failure_reason='' where event_id=?", failed) }
        assertEquals(1, rows.getValue(retry)["attempt_count"])
        assertEquals(listOf(retry), work.execute { repository.lockDue(now.plusSeconds(10), 100) }.map { it.eventId })
        assertEquals(emptyList<String>(), work.execute { repository.lockDue(now.plusSeconds(9), 100) })
    }

    @Test fun `concurrent dispatchers claim disjoint batches and deliver each event once`() {
        (1..300).forEach { record("Task_$it") }
        val published = java.util.concurrent.ConcurrentLinkedQueue<String>()
        val sender = Executors.newFixedThreadPool(8)
        val dispatch =
            DispatchProcessEventsService(
                repository,
                work,
                ProcessEventPublisher {
                    published += it.eventId
                    Thread.sleep(2)
                    ProcessEventPublishResult(ProcessEventPublishOutcome.ACCEPTED)
                },
                { _, _ -> },
                clock,
                sender,
                4,
            )
        val workers = Executors.newFixedThreadPool(4)
        try {
            workers.invokeAll((1..4).map { Callable { repeat(4) { dispatch.execute() } } }).forEach { it.get() }
        } finally {
            workers.shutdownNow()
            sender.shutdownNow()
        }
        assertEquals(300, published.size)
        assertEquals(300, published.toSet().size)
        assertEquals(
            300,
            jdbc.queryForObject("select count(*) from diflow_outbox where sent_at is not null and attempt_count=1", Int::class.java),
        )
    }

    @Test fun `listener dispatches committed events only after commit and never rolled back ones`() {
        val published = LinkedBlockingQueue<String>()
        val scheduler =
            ThreadPoolTaskScheduler().apply {
                poolSize = 1
                initialize()
            }
        // Real clock: the listener path must deliver a freshly committed event without any polling interval.
        val live = recorder(Clock.systemUTC())
        val dispatch =
            DispatchProcessEventsService(
                repository,
                work,
                ProcessEventPublisher {
                    published += it.eventId
                    ProcessEventPublishResult(ProcessEventPublishOutcome.ACCEPTED)
                },
                { _, _ -> },
                Clock.systemUTC(),
                Runnable::run,
                1,
            )
        val listener =
            PostgresProcessEventListener(source, "diflow_outbox", ProcessEventDispatchTrigger(dispatch, scheduler, Clock.systemUTC()))
        try {
            listener.start()
            Thread.sleep(500)
            published.clear()
            val committed =
                work.execute {
                    record("Committed", recorder = live).also { assertNull(published.poll(700, TimeUnit.MILLISECONDS)) }
                }
            assertEquals(committed, published.poll(5, TimeUnit.SECONDS))
            assertThrows(IllegalStateException::class.java) {
                work.execute {
                    record("RolledBack", recorder = live)
                    error("business write failed")
                }
            }
            assertNull(published.poll(1, TimeUnit.SECONDS))
            assertNotNull(
                jdbc.queryForObject("select sent_at from diflow_outbox where event_id=?", java.sql.Timestamp::class.java, committed),
            )
        } finally {
            listener.close()
            scheduler.shutdown()
        }
    }
}
