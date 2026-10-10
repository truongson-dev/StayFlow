package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ListRoleTemplatesUseCase
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.query.ListRoleTemplatesQuery
import com.diid.stayflow.authorization.application.result.RoleTemplateResult
import com.diid.stayflow.authorization.application.service.mapper.toDomainActor
import com.diid.stayflow.authorization.domain.port.outbound.RoleTemplateRepository

class ListRoleTemplatesService(
    private val work: AuthorizationUnitOfWork,
    private val guard: AuthorizationGuard,
    private val roles: RoleTemplateRepository,
) : ListRoleTemplatesUseCase {
    override fun execute(query: ListRoleTemplatesQuery) =
        work.execute {
            guard.requireCatalog(query.actor.toDomainActor())
            roles.findAll().sortedBy { it.code }.map { RoleTemplateResult(it.code, it.name, it.description, it.active, it.permissionCodes) }
        }
}
