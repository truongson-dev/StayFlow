package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.RetryRejectedProcessEventCommand
import com.diid.stayflow.analytic.application.port.inbound.RetryRejectedProcessEventUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventWakeup
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessEventRetry
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRetryRepository
import java.time.Clock

class RetryRejectedProcessEventService(
    private val identity: AnalyticIdentity,
    private val authorization: AnalyticAuthorization,
    private val work: AnalyticUnitOfWork,
    private val events: ProcessEventRepository,
    private val retries: ProcessEventRetryRepository,
    private val clock: Clock,
    private val wakeup: ProcessEventWakeup,
    private val boundary: AnalyticBoundary,
) : RetryRejectedProcessEventUseCase {
    override fun execute(command: RetryRejectedProcessEventCommand) =
        boundary.execute {
            work.execute {
                authorization.require(identity.current(), command.accommodationId, ProcessEventRecoveryAccess.PERMISSION)
                val event = events.lockForRecovery(command.accommodationId, command.eventId)
                analyticRequire(event != null, AnalyticFailureKind.NOT_FOUND, "Process event not found")
                val actor = identity.current()
                authorization.require(actor, command.accommodationId, ProcessEventRecoveryAccess.PERMISSION)
                if (!retries.exists(command.eventId, command.expectedFailedAt)) {
                    val now = clock.instant()
                    val pending = requireNotNull(event).retryRejected(command.expectedFailedAt, now)
                    val retry =
                        ProcessEventRetry(
                            event.eventId,
                            event.accommodationId,
                            command.expectedFailedAt,
                            event.failureReason,
                            actor.type,
                            actor.id,
                            command.reason.trim(),
                            now,
                        )
                    retries.append(retry)
                    events.updateDeliveries(listOf(pending))
                    wakeup.recorded()
                }
            }
        }
}
