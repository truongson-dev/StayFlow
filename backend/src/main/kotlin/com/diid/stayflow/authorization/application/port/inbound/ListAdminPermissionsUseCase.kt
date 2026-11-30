package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.result.AdminPermissionResult

interface ListAdminPermissionsUseCase {
    fun execute(): List<AdminPermissionResult>
}
