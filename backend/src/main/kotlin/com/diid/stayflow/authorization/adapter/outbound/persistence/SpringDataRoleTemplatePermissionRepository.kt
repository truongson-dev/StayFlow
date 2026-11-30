package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.RoleTemplatePermissionId
import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.RoleTemplatePermissionJpaEntity
import jakarta.persistence.LockModeType
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import java.time.Instant

interface SpringDataRoleTemplatePermissionRepository : JpaRepository<RoleTemplatePermissionJpaEntity, RoleTemplatePermissionId>
