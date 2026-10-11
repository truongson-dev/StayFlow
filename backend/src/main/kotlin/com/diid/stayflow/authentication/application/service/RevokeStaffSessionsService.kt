package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.RevokeStaffSessionsCommand
import com.diid.stayflow.authentication.application.port.inbound.RevokeStaffSessionsUseCase
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository

class RevokeStaffSessionsService(
    private val work: IdentityUnitOfWork,
    private val sessions: RefreshSessionRepository,
) : RevokeStaffSessionsUseCase {
    override fun execute(command: RevokeStaffSessionsCommand) =
        work.execute {
            val subject = Subject(SubjectType.STAFF, command.staffId, command.accommodationId)
            sessions.revokeSubject(subject, command.now)
        }
}
