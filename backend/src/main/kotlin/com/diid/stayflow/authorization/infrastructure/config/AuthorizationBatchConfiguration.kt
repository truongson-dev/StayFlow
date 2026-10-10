package com.diid.stayflow.authorization.infrastructure.config

import com.diid.stayflow.authorization.adapter.outbound.persistence.JpaPermissionHolderRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.JpaStaffAccessBatchRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.mapper.AuthorizationPersistenceMapper
import com.diid.stayflow.authorization.application.port.inbound.ListPermissionHoldersUseCase
import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessBatchUseCase
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.service.AuthorizationGuard
import com.diid.stayflow.authorization.application.service.ListPermissionHoldersService
import com.diid.stayflow.authorization.application.service.ReadStaffAccessBatchService
import com.diid.stayflow.authorization.domain.port.outbound.PermissionHolderRepository
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessBatchRepository
import com.diid.stayflow.authorization.domain.service.EffectiveAccessPolicy
import jakarta.persistence.EntityManager
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class AuthorizationBatchConfiguration {
    @Bean fun staffAccessBatchRepository(
        em: EntityManager,
        mapper: AuthorizationPersistenceMapper,
    ): StaffAccessBatchRepository = JpaStaffAccessBatchRepository(em, mapper)

    @Bean fun readStaffAccessBatch(
        work: AuthorizationUnitOfWork,
        accesses: StaffAccessBatchRepository,
        permissions: PermissionRepository,
        policy: EffectiveAccessPolicy,
    ): ReadStaffAccessBatchUseCase = ReadStaffAccessBatchService(work, accesses, permissions, policy)

    @Bean fun permissionHolderRepository(
        em: EntityManager,
        mapper: AuthorizationPersistenceMapper,
    ): PermissionHolderRepository = JpaPermissionHolderRepository(em, mapper)

    @Bean fun listPermissionHolders(
        work: AuthorizationUnitOfWork,
        holders: PermissionHolderRepository,
        permissions: PermissionRepository,
        policy: EffectiveAccessPolicy,
        guard: AuthorizationGuard,
    ): ListPermissionHoldersUseCase = ListPermissionHoldersService(work, holders, permissions, policy, guard)
}
