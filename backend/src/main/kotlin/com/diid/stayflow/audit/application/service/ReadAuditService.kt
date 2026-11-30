package com.diid.stayflow.audit.application.service

import com.diid.stayflow.audit.application.port.inbound.ReadAuditUseCase
import com.diid.stayflow.audit.application.port.outbound.AuditAccess
import com.diid.stayflow.audit.application.port.outbound.AuditUnitOfWork
import com.diid.stayflow.audit.application.query.AuditListQuery
import com.diid.stayflow.audit.application.result.AuditActorOptionResult
import com.diid.stayflow.audit.application.result.AuditCatalogResult
import com.diid.stayflow.audit.application.result.AuditEventResult
import com.diid.stayflow.audit.application.result.AuditFailure
import com.diid.stayflow.audit.application.result.AuditLinkResult
import com.diid.stayflow.audit.application.result.AuditPageResult
import com.diid.stayflow.audit.application.result.AuditRoomOptionResult
import com.diid.stayflow.audit.domain.model.AuditEvent
import com.diid.stayflow.audit.domain.model.AuditFilter
import com.diid.stayflow.audit.domain.port.outbound.AuditEventRepository
import java.time.Duration

class ReadAuditService(
    private val access: AuditAccess,
    private val work: AuditUnitOfWork,
    private val events: AuditEventRepository,
) : ReadAuditUseCase {
    override fun list(query: AuditListQuery): AuditPageResult =
        work.read {
            access.requireRead(query.accommodationId)
            if (query.size !in 1..100 || !query.from.isBefore(query.to) || Duration.between(query.from, query.to) > Duration.ofDays(366) ||
                query.searchActions.size > 200 || query.searchActions.any { !it.matches(AuditInput.ACTION) } ||
                query.actions.size > 200 || query.actions.any { !it.matches(AuditInput.ACTION) } ||
                !AuditInput.identifier(query.accommodationId) || !AuditInput.optionalIdentifier(query.actorId) ||
                !AuditInput.optionalIdentifier(query.entityId) || !AuditInput.optionalIdentifier(query.beforeId) ||
                (query.entityType != null && !query.entityType.matches(AuditInput.TYPE)) ||
                query.from < AuditInput.MIN_TIME || query.to > AuditInput.MAX_TIME ||
                (query.beforeTime != null && (query.beforeTime < query.from || query.beforeTime >= query.to)) ||
                (query.search?.length ?: 0) > 200 ||
                (query.beforeTime == null) != (query.beforeId == null) ||
                (query.actorType != null && query.actorType !in setOf("OWNER", "STAFF", "GUEST", "SYSTEM"))
            ) {
                throw AuditFailure("AUDIT_INVALID_INPUT", 400)
            }
            val rows =
                events.list(
                    AuditFilter(
                        query.accommodationId,
                        query.from,
                        query.to,
                        query.actions,
                        query.actorType,
                        query.actorId,
                        query.entityType,
                        query.entityId,
                        query.search,
                        query.beforeTime,
                        query.beforeId,
                        query.size,
                        query.searchActions,
                    ),
                )
            val page = rows.take(query.size)
            val cursor = page.lastOrNull()?.takeIf { rows.size > query.size }
            AuditPageResult(page.map { it.result() }, cursor?.occurredAt, cursor?.id)
        }

    override fun detail(
        accommodationId: String,
        id: String,
    ): AuditEventResult =
        work.read {
            access.requireRead(accommodationId)
            if (!AuditInput.identifier(accommodationId) || !AuditInput.identifier(id)) throw AuditFailure("AUDIT_INVALID_INPUT", 400)
            (events.find(accommodationId, id) ?: throw AuditFailure("AUDIT_NOT_FOUND", 404)).result()
        }

    override fun catalog(accommodationId: String): AuditCatalogResult =
        work.read {
            access.requireRead(accommodationId)
            val actors = events.actors(accommodationId)
            val rooms = events.rooms(accommodationId)
            AuditCatalogResult(
                events.actions(accommodationId),
                events.firstRecordedAt(accommodationId),
                actors.take(1000).map { AuditActorOptionResult(it.actorType, it.actorId, it.actorName) },
                rooms.take(1000).map { AuditRoomOptionResult(it.entityId, it.entityLabel) },
                actors.size > 1000,
                rooms.size > 1000,
            )
        }

    private fun AuditEvent.result() =
        AuditEventResult(
            id,
            actionCode,
            actorType,
            actorId,
            targetType,
            targetId,
            occurredAt,
            recordedAt,
            changes,
            details,
            links.map { AuditLinkResult(it.entityType, it.entityId, it.entityLabel) },
            reason,
            correlationId,
            actorName,
        )
}
