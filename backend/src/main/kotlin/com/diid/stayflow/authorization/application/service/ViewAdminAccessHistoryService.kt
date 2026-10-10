package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ViewAdminAccessHistoryUseCase
import com.diid.stayflow.authorization.application.query.AdminPageQuery
import com.diid.stayflow.authorization.application.result.AdminAccessChangeResult
import com.diid.stayflow.authorization.application.result.AdminPageResult
import com.diid.stayflow.authorization.application.service.mapper.result

class ViewAdminAccessHistoryService(
    private val flow: AdminAccessWorkflow,
) : ViewAdminAccessHistoryUseCase {
    override fun execute(
        accountId: String,
        query: AdminPageQuery,
    ) = flow.work.execute {
        val actor = flow.require("admin.access.history")
        val target =
            flow.repository.find(accountId)
                ?: throw com.diid.stayflow.authorization.domain.exception.AuthorizationFailure(
                    "ADMIN_ACCOUNT_NOT_FOUND",
                    com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind.NOT_FOUND,
                )
        flow.requireTargetScope(actor, target)
        val rows = flow.repository.history(accountId, query.offset(), query.size + 1)
        AdminPageResult(
            rows.take(query.size).map {
                AdminAccessChangeResult(
                    it.id,
                    it.actorAccountId,
                    it.targetAccountId,
                    it.action,
                    it.before,
                    it.after,
                    it.revision,
                    it.occurredAt,
                )
            },
            query.page,
            query.size,
            rows.size > query.size,
        )
    }
}
