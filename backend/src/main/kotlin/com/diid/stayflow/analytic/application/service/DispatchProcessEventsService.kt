package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.inbound.DispatchProcessEventsUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishOutcome
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublishResult
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventPublisher
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventRejections
import com.diid.stayflow.analytic.application.result.DispatchProcessEventsResult
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import com.diid.stayflow.analytic.domain.service.ProcessEventBackoff
import java.time.Clock
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executor
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Claims one batch in a single transaction, publishes it over [concurrency] parallel lanes and settles every
 * outcome in a single transaction. DiFlow deduplicates by event ID and tolerates out-of-order sequences. Every
 * rejection is stored with DiFlow's reason and reported after the settlement commits.
 */
class DispatchProcessEventsService(
    private val repository: ProcessEventRepository,
    private val work: AnalyticUnitOfWork,
    private val publisher: ProcessEventPublisher,
    private val rejections: ProcessEventRejections,
    private val clock: Clock,
    private val sender: Executor,
    private val concurrency: Int,
    private val backoff: ProcessEventBackoff = ProcessEventBackoff(),
) : DispatchProcessEventsUseCase {
    init {
        require(concurrency > 0) { "Dispatch concurrency must be positive" }
    }

    override fun execute(): DispatchProcessEventsResult {
        val claimed =
            work.execute {
                val now = clock.instant()
                repository.lockDue(now, BATCH_SIZE).map { it.attempt(now, backoff) }.also(repository::updateDeliveries)
            }
        if (claimed.isEmpty()) return DispatchProcessEventsResult(work.execute { repository.nextAttemptAt() }, false)
        // No database lock is held while DiFlow is called; the claimed backoff guards concurrent workers.
        val outcomes = publish(claimed)
        val rejected = work.execute { settle(claimed, outcomes) }
        rejected.events.forEach { rejections.report(it, rejected.failedEvents) }
        // Unattempted events wait for the failed event's backoff instead of hammering an unreachable DiFlow.
        val unavailable = claimed.filter { outcomes[it.eventId]?.outcome == ProcessEventPublishOutcome.UNAVAILABLE }
        if (unavailable.isNotEmpty()) return DispatchProcessEventsResult(unavailable.minOf { it.nextAttemptAt }, true)
        return DispatchProcessEventsResult(work.execute { repository.nextAttemptAt() }, false)
    }

    private fun publish(claimed: List<ProcessEvent>): Map<String, ProcessEventPublishResult> {
        val outcomes = ConcurrentHashMap<String, ProcessEventPublishResult>()
        val unavailable = AtomicBoolean()
        val lanes = claimed.withIndex().groupBy({ it.index % concurrency }, { it.value }).values
        CompletableFuture
            .allOf(
                *lanes
                    .map { lane ->
                        CompletableFuture.runAsync({
                            for (event in lane) {
                                if (unavailable.get()) return@runAsync
                                val outcome =
                                    try {
                                        publisher.publish(event)
                                    } catch (_: Exception) {
                                        ProcessEventPublishResult(ProcessEventPublishOutcome.UNAVAILABLE)
                                    }
                                outcomes[event.eventId] = outcome
                                if (outcome.outcome == ProcessEventPublishOutcome.UNAVAILABLE) unavailable.set(true)
                            }
                        }, sender)
                    }.toTypedArray(),
            ).join()
        return outcomes
    }

    private fun settle(
        claimed: List<ProcessEvent>,
        outcomes: Map<String, ProcessEventPublishResult>,
    ): Rejected {
        val attempts = claimed.associate { it.eventId to it.attemptCount }
        val now = clock.instant()
        val changed =
            repository.lockPending(attempts.keys).mapNotNull { current ->
                // A late answer from a superseded lease cannot settle a newer attempt or recovery.
                if (current.attemptCount != attempts[current.eventId]) return@mapNotNull null
                val result = outcomes[current.eventId]
                when (result?.outcome) {
                    ProcessEventPublishOutcome.ACCEPTED, ProcessEventPublishOutcome.DUPLICATE -> current.sent(now)

                    ProcessEventPublishOutcome.REJECTED -> current.failed(now, result?.reason)

                    ProcessEventPublishOutcome.RETRYABLE, ProcessEventPublishOutcome.UNAVAILABLE -> null

                    // Never sent: give the claim back unless another dispatcher has claimed the event since.
                    null -> current.takeIf { it.attemptCount == attempts[it.eventId] }?.releaseAttempt(now)
                }
            }
        if (changed.isNotEmpty()) repository.updateDeliveries(changed)
        val rejected = changed.filter { it.failedAt != null }
        return Rejected(rejected, if (rejected.isEmpty()) 0 else repository.failedCount())
    }

    private class Rejected(
        val events: List<ProcessEvent>,
        val failedEvents: Long,
    )

    companion object {
        const val BATCH_SIZE = 100
    }
}
