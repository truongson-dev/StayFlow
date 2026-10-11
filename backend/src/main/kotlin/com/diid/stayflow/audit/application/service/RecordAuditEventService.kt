package com.diid.stayflow.audit.application.service

import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.audit.application.port.outbound.AuditActorNames
import com.diid.stayflow.audit.application.port.outbound.AuditUnitOfWork
import com.diid.stayflow.audit.domain.model.AuditEvent
import com.diid.stayflow.audit.domain.model.AuditLink
import com.diid.stayflow.audit.domain.port.outbound.AuditEventRepository
import java.time.Clock
import java.util.UUID

/** Internal port only. Business callers supply allowlisted fields inside their existing write transaction. */
class RecordAuditEventService(
    private val work: AuditUnitOfWork,
    private val events: AuditEventRepository,
    private val clock: Clock,
    private val names: AuditActorNames,
) : RecordAuditEventUseCase {
    override fun execute(command: RecordAuditEventCommand) {
        require(AuditInput.identifier(command.accommodationId) && AuditInput.identifier(command.targetId))
        require(command.actionCode.matches(AuditInput.ACTION))
        require(command.actorType in setOf("OWNER", "STAFF", "GUEST", "SYSTEM"))
        require(command.actorType == "SYSTEM" || !command.actorId.isNullOrBlank())
        require(AuditInput.optionalIdentifier(command.actorId) && command.targetType.matches(AuditInput.TYPE))
        require(command.occurredAt >= AuditInput.MIN_TIME && command.occurredAt <= AuditInput.MAX_TIME)
        require(command.reason == null || (command.reason.length <= 4000 && '\u0000' !in command.reason))
        require(command.deduplicationKey == null || (command.deduplicationKey.isNotBlank() && command.deduplicationKey.length <= 512))
        require(AuditInput.optionalIdentifier(command.correlationId))
        require(
            command.links.size <= 1000 &&
                command.links.all {
                    it.entityType.matches(AuditInput.TYPE) && AuditInput.identifier(it.entityId) &&
                        (it.entityLabel == null || '\u0000' !in it.entityLabel)
                },
        )
        AuditInput.payload(mapOf("changes" to command.changes, "details" to command.details))
        val id = UUID.randomUUID().toString()
        work.mandatory {
            events.append(
                AuditEvent(
                    id,
                    command.accommodationId,
                    command.actionCode,
                    command.actorType,
                    command.actorId,
                    command.targetType,
                    command.targetId,
                    command.occurredAt,
                    clock.instant(),
                    command.changes,
                    command.details,
                    (
                        command.links.map { AuditLink(it.entityType, it.entityId, it.entityLabel) } +
                            AuditLink(command.targetType, command.targetId)
                    ).distinctBy { it.entityType to it.entityId },
                    command.reason,
                    command.deduplicationKey ?: id,
                    command.correlationId,
                    names.name(command.accommodationId, command.actorType, command.actorId),
                ),
            )
        }
    }
}
