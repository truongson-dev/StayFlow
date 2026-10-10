package com.diid.stayflow.agency.infrastructure.config

import com.diid.stayflow.agency.adapter.outbound.email.EmailAgencyMail
import com.diid.stayflow.agency.adapter.outbound.persistence.JpaAgencyAccountRepository
import com.diid.stayflow.agency.adapter.outbound.persistence.mapper.AgencyPersistenceMapper
import com.diid.stayflow.agency.adapter.outbound.transaction.SpringAgencyUnitOfWork
import com.diid.stayflow.agency.application.port.inbound.ChangeAgencyStatusUseCase
import com.diid.stayflow.agency.application.port.inbound.CreateAgencyUseCase
import com.diid.stayflow.agency.application.port.inbound.ListAgenciesUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyContactsUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyDirectoryUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyIdentityContextUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyLoginProfileUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyUseCase
import com.diid.stayflow.agency.application.port.inbound.UpdateAgencyUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyAuthorization
import com.diid.stayflow.agency.application.port.outbound.AgencyClients
import com.diid.stayflow.agency.application.port.outbound.AgencyCredentials
import com.diid.stayflow.agency.application.port.outbound.AgencyIdentity
import com.diid.stayflow.agency.application.port.outbound.AgencyInbox
import com.diid.stayflow.agency.application.port.outbound.AgencyMail
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.service.AgencyAccess
import com.diid.stayflow.agency.application.service.ChangeAgencyStatusService
import com.diid.stayflow.agency.application.service.CreateAgencyService
import com.diid.stayflow.agency.application.service.ListAgenciesService
import com.diid.stayflow.agency.application.service.ReadAgencyContactsService
import com.diid.stayflow.agency.application.service.ReadAgencyDirectoryService
import com.diid.stayflow.agency.application.service.ReadAgencyIdentityContextService
import com.diid.stayflow.agency.application.service.ReadAgencyLoginProfileService
import com.diid.stayflow.agency.application.service.ReadAgencyService
import com.diid.stayflow.agency.application.service.UpdateAgencyService
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyAssignmentRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import jakarta.persistence.EntityManager
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class AgencyConfiguration {
    @Bean fun agencyWebMapper() =
        com.diid.stayflow.agency.adapter.inbound.web.mapper
            .AgencyWebMapper()

    @Bean fun agencyUnitOfWork(manager: PlatformTransactionManager): AgencyUnitOfWork = SpringAgencyUnitOfWork(manager)

    @Bean fun agencyRepository(em: EntityManager) = JpaAgencyAccountRepository(em, AgencyPersistenceMapper())

    @Bean fun agencyAccess(
        identity: AgencyIdentity,
        permissions: AgencyAuthorization,
        workspace: AgencyWorkspaceRepository,
    ) = AgencyAccess(identity, permissions, workspace)

    @Bean fun readAgencyIdentity(
        accounts: AgencyAccountRepository,
        work: AgencyUnitOfWork,
    ): ReadAgencyIdentityContextUseCase = ReadAgencyIdentityContextService(accounts, work)

    @Bean fun readAgencyDirectory(
        accounts: AgencyWorkspaceRepository,
        work: AgencyUnitOfWork,
    ): ReadAgencyDirectoryUseCase = ReadAgencyDirectoryService(accounts, work)

    @Bean fun readAgencyContacts(
        accounts: AgencyWorkspaceRepository,
        work: AgencyUnitOfWork,
    ): ReadAgencyContactsUseCase = ReadAgencyContactsService(accounts, work)

    @Bean fun readAgencyLoginProfile(
        profiles: ReadAgencyIdentityContextUseCase,
        work: AgencyUnitOfWork,
        workspace: AgencyWorkspaceRepository,
    ): ReadAgencyLoginProfileUseCase = ReadAgencyLoginProfileService(profiles, work, workspace)

    @Bean fun createAgency(
        work: AgencyUnitOfWork,
        access: AgencyAccess,
        accounts: AgencyAccountRepository,
        clock: Clock,
        credentials: AgencyCredentials,
        workspace: AgencyWorkspaceRepository,
        mail: AgencyMail,
    ): CreateAgencyUseCase = CreateAgencyService(work, access, accounts, clock, credentials, workspace, mail)

    @Bean fun updateAgency(
        work: AgencyUnitOfWork,
        access: AgencyAccess,
        accounts: AgencyWorkspaceRepository,
        clock: Clock,
    ): UpdateAgencyUseCase = UpdateAgencyService(work, access, accounts, clock)

    @Bean fun changeAgencyStatus(
        work: AgencyUnitOfWork,
        access: AgencyAccess,
        accounts: AgencyAccountRepository,
        clock: Clock,
        credentials: AgencyCredentials,
        clients: AgencyClients,
        inbox: AgencyInbox,
        workspace: AgencyWorkspaceRepository,
        assignments: AgencyAssignmentRepository,
        mail: AgencyMail,
    ): ChangeAgencyStatusUseCase =
        ChangeAgencyStatusService(work, access, accounts, clock, credentials, clients, inbox, assignments, workspace, mail)

    @Bean fun agencyMail(
        mailer: AfterCommitMailer,
        notices: MailNotices,
    ): AgencyMail = EmailAgencyMail(mailer, notices)

    @Bean fun readAgency(
        work: AgencyUnitOfWork,
        access: AgencyAccess,
        accounts: AgencyWorkspaceRepository,
    ): ReadAgencyUseCase = ReadAgencyService(work, access, accounts)

    @Bean fun listAgencies(
        work: AgencyUnitOfWork,
        access: AgencyAccess,
        accounts: AgencyWorkspaceRepository,
    ): ListAgenciesUseCase = ListAgenciesService(work, access, accounts)
}
