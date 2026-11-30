package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.inbound.AgencyClientLifecycleUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.exception.forbidden
import com.diid.stayflow.agency.domain.exception.invalid
import com.diid.stayflow.agency.domain.model.AgencyClientAssignment
import com.diid.stayflow.agency.domain.model.AgencyClientKind
import com.diid.stayflow.agency.domain.model.AgencyResponsibility
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyAssignmentRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.UUID

class AgencyClientLifecycleService(
    private val work: AgencyUnitOfWork,
    private val workspace: AgencyWorkspaceRepository,
    private val accounts: AgencyAccountRepository,
    private val assignments: AgencyAssignmentRepository,
    private val clock: Clock,
) : AgencyClientLifecycleUseCase {
    override fun lockMember(
        accountId: String,
        organizationId: String,
    ) {
        work.execute {
            if (accounts.find(accountId, true)?.active != true) forbidden()
            val organization = workspace.organization(organizationId, true) ?: forbidden()
            organization.requireActive()
            val member = workspace.currentMembership(accountId) ?: forbidden()
            if (member.organizationId != organization.id) forbidden()
        }
    }

    override fun acquired(
        kind: String,
        targetId: String,
        accountId: String,
        organizationId: String,
    ) {
        work.execute {
            // The caller already holds the member/organization lock acquired before creating or claiming the client.
            val member = workspace.currentMembership(accountId) ?: forbidden()
            if (member.organizationId != organizationId || targetId.isBlank()) forbidden()
            val type = kind(kind)
            val rows = assignments.current(type, targetId)
            if (rows.any {
                    it.organizationId != organizationId
                }
            ) {
                conflict("Release old assignments before acquiring the client", "AGENCY_ASSIGNMENT_CHANGED")
            }
            if (rows.any { it.responsibility == AgencyResponsibility.CONSULTING }) return@execute
            val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
            assignments.save(
                AgencyClientAssignment(
                    UUID.randomUUID().toString(),
                    organizationId,
                    member.id,
                    type,
                    targetId,
                    AgencyResponsibility.CONSULTING,
                    member.id,
                    now,
                ),
            )
            workspace.appendActivity(UUID.randomUUID().toString(), organizationId, accountId, "CLIENT_ACQUIRED", targetId, now)
        }
    }

    override fun released(
        kind: String,
        targetId: String,
    ) {
        work.execute {
            if (targetId.isBlank()) invalid("Client is required")
            val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
            assignments.current(kind(kind), targetId).forEach { assignments.save(it.end(now)) }
        }
    }

    private fun kind(value: String) = AgencyClientKind.entries.find { it.name == value } ?: invalid("Unknown client kind")
}
