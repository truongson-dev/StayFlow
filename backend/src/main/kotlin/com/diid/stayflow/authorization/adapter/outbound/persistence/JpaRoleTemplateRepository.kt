package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.mapper.AuthorizationPersistenceMapper
import com.diid.stayflow.authorization.domain.port.outbound.RoleTemplateRepository

class JpaRoleTemplateRepository(
    private val rows: SpringDataRoleTemplateRepository,
    private val memberships: SpringDataRoleTemplatePermissionRepository,
    private val mapper: AuthorizationPersistenceMapper,
) : RoleTemplateRepository {
    override fun findAll() =
        memberships.findAll().groupBy { it.roleCode }.let { permissions ->
            rows.findAll().map { mapper.role(it, permissions[it.code].orEmpty().map { p -> p.permissionCode }.toSet()) }
        }
}
