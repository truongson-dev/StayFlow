package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.inbound.RevokeAgencySessionsUseCase
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import java.time.Clock

class RevokeAgencySessionsService(
    private val sessions: RefreshSessionRepository,
    private val work: AuthenticationTransaction,
    private val clock: Clock,
) : RevokeAgencySessionsUseCase {
    override fun execute(agencyId: String) =
        work.execute { sessions.revokeSubject(Subject(SubjectType.AGENCY, agencyId, null), clock.instant()) }
}
