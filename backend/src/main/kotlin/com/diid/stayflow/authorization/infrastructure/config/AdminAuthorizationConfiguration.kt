package com.diid.stayflow.authorization.infrastructure.config
import com.diid.stayflow.authorization.adapter.outbound.persistence.JpaAdminAccessRepository
import com.diid.stayflow.authorization.adapter.outbound.persistence.mapper.AdminAccessPersistenceMapper
import com.diid.stayflow.authorization.application.port.inbound.ApplyAdminTemplateUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.GrantAdminPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.InitializeAdminAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListAdminAccountsUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListAdminPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListAdminTemplatesUseCase
import com.diid.stayflow.authorization.application.port.inbound.RevokeAdminPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.SaveAdminPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.SaveAdminTemplateUseCase
import com.diid.stayflow.authorization.application.port.inbound.ViewAdminAccessHistoryUseCase
import com.diid.stayflow.authorization.application.port.inbound.ViewAdminAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.ViewMyAdminAccessUseCase
import com.diid.stayflow.authorization.application.port.outbound.AdminIdentity
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.service.AdminAccessWorkflow
import com.diid.stayflow.authorization.application.service.ApplyAdminTemplateService
import com.diid.stayflow.authorization.application.service.AuthorizeAdminActionService
import com.diid.stayflow.authorization.application.service.GrantAdminPermissionsService
import com.diid.stayflow.authorization.application.service.InitializeAdminAccessService
import com.diid.stayflow.authorization.application.service.ListAdminAccountsService
import com.diid.stayflow.authorization.application.service.ListAdminPermissionsService
import com.diid.stayflow.authorization.application.service.ListAdminTemplatesService
import com.diid.stayflow.authorization.application.service.RevokeAdminPermissionsService
import com.diid.stayflow.authorization.application.service.SaveAdminPermissionsService
import com.diid.stayflow.authorization.application.service.SaveAdminTemplateService
import com.diid.stayflow.authorization.application.service.ViewAdminAccessHistoryService
import com.diid.stayflow.authorization.application.service.ViewAdminAccessService
import com.diid.stayflow.authorization.application.service.ViewMyAdminAccessService
import com.diid.stayflow.authorization.domain.port.outbound.AdminAccessRepository
import com.diid.stayflow.authorization.domain.service.AdminAccessPolicy
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.persistence.EntityManager
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class AdminAuthorizationConfiguration {
    @Bean fun saveAdminPermissions(flow: AdminAccessWorkflow): SaveAdminPermissionsUseCase = SaveAdminPermissionsService(flow)

    @Bean fun adminAccessWebMapper() =
        com.diid.stayflow.authorization.adapter.inbound.web.mapper
            .AdminAccessWebMapper()

    @Bean fun adminAccessRepository(
        em: EntityManager,
        json: ObjectMapper,
    ): AdminAccessRepository = JpaAdminAccessRepository(em, AdminAccessPersistenceMapper(json))

    @Bean fun adminAccessWorkflow(
        repository: AdminAccessRepository,
        identity: AdminIdentity,
        work: AuthorizationUnitOfWork,
        clock: Clock,
    ) = AdminAccessWorkflow(repository, identity, work, AdminAccessPolicy(), clock)

    @Bean fun authorizeAdminAction(flow: AdminAccessWorkflow): AuthorizeAdminActionUseCase = AuthorizeAdminActionService(flow)

    @Bean fun initializeAdminAccess(flow: AdminAccessWorkflow): InitializeAdminAccessUseCase = InitializeAdminAccessService(flow)

    @Bean fun listAdminPermissions(flow: AdminAccessWorkflow): ListAdminPermissionsUseCase = ListAdminPermissionsService(flow)

    @Bean fun viewMyAdminAccess(flow: AdminAccessWorkflow): ViewMyAdminAccessUseCase = ViewMyAdminAccessService(flow)

    @Bean fun listAdminAccounts(flow: AdminAccessWorkflow): ListAdminAccountsUseCase = ListAdminAccountsService(flow)

    @Bean fun viewAdminAccess(flow: AdminAccessWorkflow): ViewAdminAccessUseCase = ViewAdminAccessService(flow)

    @Bean fun viewAdminAccessHistory(flow: AdminAccessWorkflow): ViewAdminAccessHistoryUseCase = ViewAdminAccessHistoryService(flow)

    @Bean fun grantAdminPermissions(flow: AdminAccessWorkflow): GrantAdminPermissionsUseCase = GrantAdminPermissionsService(flow)

    @Bean fun revokeAdminPermissions(flow: AdminAccessWorkflow): RevokeAdminPermissionsUseCase = RevokeAdminPermissionsService(flow)

    @Bean fun applyAdminTemplate(flow: AdminAccessWorkflow): ApplyAdminTemplateUseCase = ApplyAdminTemplateService(flow)

    @Bean fun listAdminTemplates(flow: AdminAccessWorkflow): ListAdminTemplatesUseCase = ListAdminTemplatesService(flow)

    @Bean fun saveAdminTemplate(flow: AdminAccessWorkflow): SaveAdminTemplateUseCase = SaveAdminTemplateService(flow)
}
