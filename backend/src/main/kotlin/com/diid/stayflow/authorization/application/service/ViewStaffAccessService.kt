package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ViewStaffAccessUseCase
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.query.ViewStaffAccessQuery
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository

class ViewStaffAccessService(
    private val work: AuthorizationUnitOfWork,
    private val guard: AuthorizationGuard,
    private val accesses: StaffAccessRepository,
) : ViewStaffAccessUseCase {
    override fun execute(query: ViewStaffAccessQuery) =
        work.execute {
            guard.requireAction(query.actor, "authorization.staff_access.read", query.accommodationId)
            accesses.find(query.staffId, query.accommodationId)?.toResult()
                ?: throw AuthorizationFailure("STAFF_ACCESS_NOT_FOUND", AuthorizationFailureKind.NOT_FOUND)
        }
}
