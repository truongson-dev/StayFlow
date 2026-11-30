package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.ListPermissionsQuery
import com.diid.stayflow.authorization.application.result.PermissionResult

fun interface ListPermissionsUseCase {
    fun execute(query: ListPermissionsQuery): List<PermissionResult>
}
