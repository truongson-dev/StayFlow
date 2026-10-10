package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ListAdminAccountsUseCase
import com.diid.stayflow.authorization.application.query.AdminPageQuery
import com.diid.stayflow.authorization.application.result.AdminPageResult
import com.diid.stayflow.authorization.application.service.mapper.result

class ListAdminAccountsService(
    private val flow: AdminAccessWorkflow,
) : ListAdminAccountsUseCase {
    override fun execute(query: AdminPageQuery) =
        flow.work.execute {
            val actor = flow.require("admin.access.read")
            val rows =
                if (actor.actor.type == com.diid.stayflow.authorization.domain.model.AdminActorType.ADMIN) {
                    flow.repository.list(query.offset(), query.size + 1)
                } else {
                    val scope = flow.identity.find(actor.actor)
                    if (scope?.agencyAdministrator !=
                        true
                    ) {
                        throw com.diid.stayflow.authorization.domain.exception
                            .AuthorizationFailure("PERMISSION_DENIED")
                    }
                    scope.agencyAccountIds
                        .sorted()
                        .mapNotNull { id ->
                            flow.repository.find(
                                com.diid.stayflow.authorization.domain.model.AdminActor(
                                    com.diid.stayflow.authorization.domain.model.AdminActorType.AGENCY,
                                    id,
                                ),
                            )
                        }.drop(query.offset())
                        .take(query.size + 1)
                }
            AdminPageResult(rows.take(query.size).map(flow::result), query.page, query.size, rows.size > query.size)
        }
}
