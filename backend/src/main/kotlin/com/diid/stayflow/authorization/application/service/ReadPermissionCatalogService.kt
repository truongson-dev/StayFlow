package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ReadPermissionCatalogUseCase
import com.diid.stayflow.authorization.application.result.PermissionResult
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository

class ReadPermissionCatalogService(
    private val repository: PermissionRepository,
) : ReadPermissionCatalogUseCase {
    override fun execute() =
        repository.findAll().filter { it.active }.sortedBy { it.code }.map {
            PermissionResult(it.code, it.domainCode, it.name, it.description, it.staffAssignable, it.active)
        }
}
