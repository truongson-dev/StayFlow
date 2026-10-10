package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.mapper.AuthorizationPersistenceMapper
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository

class JpaPermissionRepository(
    private val rows: SpringDataPermissionRepository,
    private val mapper: AuthorizationPersistenceMapper,
) : PermissionRepository {
    override fun findAll() = rows.findAll().map(mapper::permission)
}
