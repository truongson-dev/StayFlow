package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ListAdminPermissionsUseCase
import com.diid.stayflow.authorization.application.result.AdminPermissionResult
import com.diid.stayflow.authorization.application.service.mapper.result

class ListAdminPermissionsService(
    private val flow: AdminAccessWorkflow,
) : ListAdminPermissionsUseCase {
    override fun execute() =
        flow.work.execute {
            flow.require("admin.permission.read")
            flow.repository.catalog().map { AdminPermissionResult(it.code, it.domainCode, it.name, it.description, it.active) }
        }
}
