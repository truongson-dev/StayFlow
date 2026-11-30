package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ListPermissionsUseCase
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.query.ListPermissionsQuery
import com.diid.stayflow.authorization.application.result.PermissionResult
import com.diid.stayflow.authorization.application.service.mapper.toDomainActor
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository

class ListPermissionsService(
    private val work: AuthorizationUnitOfWork,
    private val guard: AuthorizationGuard,
    private val permissions: PermissionRepository,
) : ListPermissionsUseCase {
    override fun execute(query: ListPermissionsQuery) =
        work.execute {
            guard.requireCatalog(query.actor.toDomainActor())
            permissions
                .findAll()
                .sortedBy {
                    it.code
                }.map { PermissionResult(it.code, it.domainCode, it.name, it.description, it.staffAssignable, it.active) }
        }
}
