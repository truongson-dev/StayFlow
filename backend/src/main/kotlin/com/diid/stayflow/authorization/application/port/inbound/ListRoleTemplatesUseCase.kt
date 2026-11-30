package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.ListRoleTemplatesQuery
import com.diid.stayflow.authorization.application.result.RoleTemplateResult

fun interface ListRoleTemplatesUseCase {
    fun execute(query: ListRoleTemplatesQuery): List<RoleTemplateResult>
}
