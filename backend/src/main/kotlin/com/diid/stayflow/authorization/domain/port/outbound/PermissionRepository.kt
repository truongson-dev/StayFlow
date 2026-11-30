package com.diid.stayflow.authorization.domain.port.outbound

import com.diid.stayflow.authorization.domain.model.Permission

interface PermissionRepository {
    fun findAll(): List<Permission>
}
