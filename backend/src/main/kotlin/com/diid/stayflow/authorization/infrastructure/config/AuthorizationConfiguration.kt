package com.diid.stayflow.authorization.infrastructure.config

import com.diid.stayflow.authorization.adapter.inbound.web.mapper.AuthorizationWebMapper
import com.diid.stayflow.authorization.adapter.outbound.persistence.JpaAccessChangeRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.JpaPermissionRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.JpaRoleTemplateRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.JpaStaffAccessRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.SpringDataAccessChangeRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.SpringDataPermissionRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.SpringDataRoleTemplatePermissionRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.SpringDataRoleTemplateRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.SpringDataStaffAccessRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.SpringDataStaffDelegationRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.SpringDataStaffPermissionRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.SpringDataStaffRoleRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.mapper.AuthorizationPersistenceMapper
import com.diid.stayflow.authorization.adapter.outbound.transaction.SpringAuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.port.inbound.ApplyStaffRolesUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeTenantAdministrationUseCase
import com.diid.stayflow.authorization.application.port.inbound.GrantStaffPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.InitializeAgencyMembershipAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.InitializeStaffAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListRoleTemplatesUseCase
import com.diid.stayflow.authorization.application.port.inbound.PreviewInitialStaffAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.RequestApplyStaffRolesChallengeUseCase
import com.diid.stayflow.authorization.application.port.inbound.RequestGrantStaffPermissionsChallengeUseCase
import com.diid.stayflow.authorization.application.port.inbound.RequestRevokeStaffPermissionsChallengeUseCase
import com.diid.stayflow.authorization.application.port.inbound.RequestSetStaffDelegationsChallengeUseCase
import com.diid.stayflow.authorization.application.port.inbound.RevokeStaffPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.SetStaffDelegationsUseCase
import com.diid.stayflow.authorization.application.port.inbound.ViewAccessChangesUseCase
import com.diid.stayflow.authorization.application.port.inbound.ViewMyAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.ViewStaffAccessUseCase
import com.diid.stayflow.authorization.application.port.outbound.ActionVerification
import com.diid.stayflow.authorization.application.port.outbound.ActorContextReader
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationAudit
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.port.outbound.CurrentActorReader
import com.diid.stayflow.authorization.application.port.outbound.PropertyContextReader
import com.diid.stayflow.authorization.application.port.outbound.StaffDutyReader
import com.diid.stayflow.authorization.application.service.ApplyStaffRolesService
import com.diid.stayflow.authorization.application.service.AuthorizationGuard
import com.diid.stayflow.authorization.application.service.AuthorizeActionService
import com.diid.stayflow.authorization.application.service.AuthorizeTenantAdministrationService
import com.diid.stayflow.authorization.application.service.GrantStaffPermissionsService
import com.diid.stayflow.authorization.application.service.InitialStaffAccessWorkflow
import com.diid.stayflow.authorization.application.service.InitializeAgencyMembershipAccessService
import com.diid.stayflow.authorization.application.service.InitializeStaffAccessService
import com.diid.stayflow.authorization.application.service.ListPermissionsService
import com.diid.stayflow.authorization.application.service.ListRoleTemplatesService
import com.diid.stayflow.authorization.application.service.PreviewInitialStaffAccessService
import com.diid.stayflow.authorization.application.service.ReadStaffAccessService
import com.diid.stayflow.authorization.application.service.RequestApplyStaffRolesChallengeService
import com.diid.stayflow.authorization.application.service.RequestGrantStaffPermissionsChallengeService
import com.diid.stayflow.authorization.application.service.RequestRevokeStaffPermissionsChallengeService
import com.diid.stayflow.authorization.application.service.RequestSetStaffDelegationsChallengeService
import com.diid.stayflow.authorization.application.service.RevokeStaffPermissionsService
import com.diid.stayflow.authorization.application.service.SetStaffDelegationsService
import com.diid.stayflow.authorization.application.service.StaffAccessMutation
import com.diid.stayflow.authorization.application.service.ViewAccessChangesService
import com.diid.stayflow.authorization.application.service.ViewMyAccessService
import com.diid.stayflow.authorization.application.service.ViewStaffAccessService
import com.diid.stayflow.authorization.domain.port.outbound.AccessChangeRepository
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.RoleTemplateRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import com.diid.stayflow.authorization.domain.service.AuthorizationPolicy
import com.diid.stayflow.authorization.domain.service.EffectiveAccessPolicy
import com.diid.stayflow.authorization.domain.service.InitialStaffAccessPolicy
import com.diid.stayflow.authorization.domain.service.StaffAccessPolicy
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.persistence.EntityManager
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class AuthorizationConfiguration {
    @Bean fun initializeAgencyMembershipAccess(
        flow: com.diid.stayflow.authorization.application.service.AdminAccessWorkflow,
    ): InitializeAgencyMembershipAccessUseCase = InitializeAgencyMembershipAccessService(flow)

    @Bean fun readPermissionCatalog(
        permissions: PermissionRepository,
    ): com.diid.stayflow.authorization.application.port.inbound.ReadPermissionCatalogUseCase =
        com.diid.stayflow.authorization.application.service
            .ReadPermissionCatalogService(permissions)

    @Bean fun authorizationUnitOfWork(manager: PlatformTransactionManager): AuthorizationUnitOfWork = SpringAuthorizationUnitOfWork(manager)

    @Bean fun authorizationPersistenceMapper(json: ObjectMapper) = AuthorizationPersistenceMapper(json)

    @Bean fun authorizationWebMapper() = AuthorizationWebMapper()

    @Bean fun effectiveAccessPolicy() = EffectiveAccessPolicy()

    @Bean fun initialStaffAccessPolicy(effective: EffectiveAccessPolicy) = InitialStaffAccessPolicy(effective)

    @Bean fun initialStaffAccessWorkflow(
        work: AuthorizationUnitOfWork,
        current: CurrentActorReader,
        guard: AuthorizationGuard,
        actors: ActorContextReader,
        accesses: StaffAccessRepository,
        permissions: PermissionRepository,
        roles: RoleTemplateRepository,
        changes: AccessChangeRepository,
        policy: InitialStaffAccessPolicy,
        clock: Clock,
    ) = InitialStaffAccessWorkflow(work, current, guard, actors, accesses, permissions, roles, changes, policy, clock)

    @Bean fun previewInitialStaffAccess(workflow: InitialStaffAccessWorkflow): PreviewInitialStaffAccessUseCase =
        PreviewInitialStaffAccessService(workflow)

    @Bean fun initializeStaffAccess(workflow: InitialStaffAccessWorkflow): InitializeStaffAccessUseCase =
        InitializeStaffAccessService(
            workflow,
        )

    @Bean fun authorizeTenantAdministration(
        work: AuthorizationUnitOfWork,
        guard: AuthorizationGuard,
    ): AuthorizeTenantAdministrationUseCase = AuthorizeTenantAdministrationService(work, guard)

    @Bean fun authorizationPolicy() = AuthorizationPolicy()

    @Bean fun staffAccessPolicy(effective: EffectiveAccessPolicy) = StaffAccessPolicy(effective)

    @Bean fun authorizationPermissions(
        rows: SpringDataPermissionRepository,
        mapper: AuthorizationPersistenceMapper,
    ): PermissionRepository = JpaPermissionRepository(rows, mapper)

    @Bean fun authorizationRoleTemplates(
        rows: SpringDataRoleTemplateRepository,
        memberships: SpringDataRoleTemplatePermissionRepository,
        mapper: AuthorizationPersistenceMapper,
    ): RoleTemplateRepository = JpaRoleTemplateRepository(rows, memberships, mapper)

    @Bean fun authorizationStaffAccess(
        rows: SpringDataStaffAccessRepository,
        roles: SpringDataStaffRoleRepository,
        permissions: SpringDataStaffPermissionRepository,
        delegations: SpringDataStaffDelegationRepository,
        mapper: AuthorizationPersistenceMapper,
        entityManager: EntityManager,
    ): StaffAccessRepository = JpaStaffAccessRepository(rows, roles, permissions, delegations, mapper, entityManager)

    @Bean fun authorizationChanges(
        rows: SpringDataAccessChangeRepository,
        mapper: AuthorizationPersistenceMapper,
    ): AccessChangeRepository = JpaAccessChangeRepository(rows, mapper)

    @Bean fun authorizationGuard(
        actors: ActorContextReader,
        properties: PropertyContextReader,
        permissions: PermissionRepository,
        accesses: StaffAccessRepository,
        policy: AuthorizationPolicy,
        duty: StaffDutyReader,
        entitlements: com.diid.stayflow.authorization.application.port.outbound.PropertyEntitlementReader,
    ) = AuthorizationGuard(actors, properties, permissions, accesses, policy, duty, entitlements)

    @Bean fun authorizeAction(
        work: AuthorizationUnitOfWork,
        guard: AuthorizationGuard,
    ): AuthorizeActionUseCase = AuthorizeActionService(work, guard)

    @Bean fun readStaffAccess(
        work: AuthorizationUnitOfWork,
        accesses: StaffAccessRepository,
        permissions: PermissionRepository,
        policy: EffectiveAccessPolicy,
    ): ReadStaffAccessUseCase = ReadStaffAccessService(work, accesses, permissions, policy)

    @Bean fun listAuthorizationPermissions(
        work: AuthorizationUnitOfWork,
        guard: AuthorizationGuard,
        permissions: PermissionRepository,
    ): ListPermissionsUseCase = ListPermissionsService(work, guard, permissions)

    @Bean fun listAuthorizationRoleTemplates(
        work: AuthorizationUnitOfWork,
        guard: AuthorizationGuard,
        roles: RoleTemplateRepository,
    ): ListRoleTemplatesUseCase = ListRoleTemplatesService(work, guard, roles)

    @Bean fun viewStaffAccess(
        work: AuthorizationUnitOfWork,
        guard: AuthorizationGuard,
        accesses: StaffAccessRepository,
    ): ViewStaffAccessUseCase = ViewStaffAccessService(work, guard, accesses)

    @Bean fun viewMyAccess(
        work: AuthorizationUnitOfWork,
        guard: AuthorizationGuard,
        accesses: StaffAccessRepository,
        permissions: PermissionRepository,
        policy: EffectiveAccessPolicy,
    ): ViewMyAccessUseCase = ViewMyAccessService(work, guard, accesses, permissions, policy)

    @Bean fun viewAccessChanges(
        work: AuthorizationUnitOfWork,
        guard: AuthorizationGuard,
        changes: AccessChangeRepository,
        accesses: StaffAccessRepository,
    ): ViewAccessChangesUseCase = ViewAccessChangesService(work, guard, changes, accesses)

    @Bean fun staffAccessMutation(
        work: AuthorizationUnitOfWork,
        guard: AuthorizationGuard,
        actors: ActorContextReader,
        accesses: StaffAccessRepository,
        permissions: PermissionRepository,
        roles: RoleTemplateRepository,
        changes: AccessChangeRepository,
        verification: ActionVerification,
        policy: StaffAccessPolicy,
        clock: Clock,
        audit: AuthorizationAudit,
    ) = StaffAccessMutation(work, guard, actors, accesses, permissions, roles, changes, verification, policy, clock, audit)

    @Bean fun grantStaffPermissions(mutation: StaffAccessMutation): GrantStaffPermissionsUseCase = GrantStaffPermissionsService(mutation)

    @Bean fun requestGrantStaffPermissionsChallenge(mutation: StaffAccessMutation): RequestGrantStaffPermissionsChallengeUseCase =
        RequestGrantStaffPermissionsChallengeService(mutation)

    @Bean fun revokeStaffPermissions(mutation: StaffAccessMutation): RevokeStaffPermissionsUseCase = RevokeStaffPermissionsService(mutation)

    @Bean fun requestRevokeStaffPermissionsChallenge(mutation: StaffAccessMutation): RequestRevokeStaffPermissionsChallengeUseCase =
        RequestRevokeStaffPermissionsChallengeService(mutation)

    @Bean fun applyStaffRoles(mutation: StaffAccessMutation): ApplyStaffRolesUseCase = ApplyStaffRolesService(mutation)

    @Bean fun requestApplyStaffRolesChallenge(mutation: StaffAccessMutation): RequestApplyStaffRolesChallengeUseCase =
        RequestApplyStaffRolesChallengeService(mutation)

    @Bean fun setStaffDelegations(mutation: StaffAccessMutation): SetStaffDelegationsUseCase = SetStaffDelegationsService(mutation)

    @Bean fun requestSetStaffDelegationsChallenge(mutation: StaffAccessMutation): RequestSetStaffDelegationsChallengeUseCase =
        RequestSetStaffDelegationsChallengeService(mutation)
}
