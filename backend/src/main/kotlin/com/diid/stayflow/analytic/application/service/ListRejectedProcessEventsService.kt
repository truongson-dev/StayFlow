package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.inbound.ListRejectedProcessEventsUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.query.ListRejectedProcessEventsQuery
import com.diid.stayflow.analytic.application.result.RejectedProcessEventResult
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository

class ListRejectedProcessEventsService(
    private val identity: AnalyticIdentity,
    private val authorization: AnalyticAuthorization,
    private val work: AnalyticUnitOfWork,
    private val events: ProcessEventRepository,
    private val boundary: AnalyticBoundary,
) : ListRejectedProcessEventsUseCase {
    override fun execute(query: ListRejectedProcessEventsQuery) =
        boundary.execute {
            work.execute {
                authorization.require(identity.current(), query.accommodationId, ProcessEventRecoveryAccess.PERMISSION)
                analyticRequire(query.limit in 1..100, AnalyticFailureKind.INVALID_INPUT, "Limit must be between 1 and 100")
                events.failedEvents(query.accommodationId, query.afterEventId, query.limit).map {
                    RejectedProcessEventResult(
                        it.eventId,
                        it.processId,
                        it.processVersion,
                        it.caseId,
                        it.elementId,
                        requireNotNull(it.failedAt),
                        it.failureReason,
                        it.attemptCount,
                    )
                }
            }
        }
}
