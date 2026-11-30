package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ViewAdminAccessUseCase
import com.diid.stayflow.authorization.application.service.mapper.result
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind

class ViewAdminAccessService(
    private val flow: AdminAccessWorkflow,
) : ViewAdminAccessUseCase {
    override fun execute(accountId: String) =
        flow.work.execute {
            val actor = flow.actor()
            if (actor.accountId != accountId) flow.policy.require(actor, "admin.access.read", flow.repository.catalog())
            val target =
                flow.repository.find(
                    accountId,
                ) ?: throw AuthorizationFailure("ADMIN_ACCOUNT_NOT_FOUND", AuthorizationFailureKind.NOT_FOUND)
            flow.requireTargetScope(actor, target)
            flow.result(target)
        }
}
