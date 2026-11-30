package com.diid.stayflow.authorization.domain.port.outbound

import com.diid.stayflow.authorization.domain.model.RoleTemplate

interface RoleTemplateRepository {
    fun findAll(): List<RoleTemplate>
}
