package com.diid.stayflow.agency.infrastructure.config

import com.diid.stayflow.agency.adapter.outbound.persistence.JdbcAgencyWorkspaceRepository
import com.diid.stayflow.agency.application.port.inbound.AgencyClientLifecycleUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyAuthorization
import com.diid.stayflow.agency.application.port.outbound.AgencyCredentials
import com.diid.stayflow.agency.application.port.outbound.AgencyIdentity
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.port.outbound.ReadAgencyClientContext
import com.diid.stayflow.agency.application.service.AgencyAssignmentsService
import com.diid.stayflow.agency.application.service.AgencyClientLifecycleService
import com.diid.stayflow.agency.application.service.AgencyWorkspaceService
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyAssignmentRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class AgencyWorkspaceConfiguration {
    @Bean fun agencyTeamAccess(
        identity: AgencyIdentity,
        workspace: AgencyWorkspaceRepository,
        permissions: AgencyAuthorization,
        credentials: AgencyCredentials,
    ) = com.diid.stayflow.agency.application.service
        .AgencyTeamAccess(identity, workspace, permissions, credentials)

    @Bean fun agencyMemberHandover(
        assignments: AgencyAssignmentRepository,
        clients: ReadAgencyClientContext,
    ) = com.diid.stayflow.agency.application.service
        .AgencyMemberHandover(assignments, clients)

    @Bean fun manageAgencyMemberAccount(
        work: AgencyUnitOfWork,
        team: com.diid.stayflow.agency.application.service.AgencyTeamAccess,
        workspace: AgencyWorkspaceRepository,
        accounts: AgencyAccountRepository,
        credentials: AgencyCredentials,
        handover: com.diid.stayflow.agency.application.service.AgencyMemberHandover,
        mail: com.diid.stayflow.agency.application.port.outbound.AgencyMail,
        clock: Clock,
    ): com.diid.stayflow.agency.application.port.inbound.ManageAgencyMemberAccountUseCase =
        com.diid.stayflow.agency.application.service.ManageAgencyMemberAccountService(
            work,
            team,
            workspace,
            accounts,
            credentials,
            handover,
            mail,
            clock,
        )

    @Bean fun createAgencyMember(
        work: AgencyUnitOfWork,
        team: com.diid.stayflow.agency.application.service.AgencyTeamAccess,
        workspace: AgencyWorkspaceRepository,
        accounts: AgencyAccountRepository,
        credentials: AgencyCredentials,
        authorization: AgencyAuthorization,
        mail: com.diid.stayflow.agency.application.port.outbound.AgencyMail,
        clock: Clock,
    ): com.diid.stayflow.agency.application.port.inbound.CreateAgencyMemberUseCase =
        com.diid.stayflow.agency.application.service.CreateAgencyMemberService(
            work,
            team,
            workspace,
            accounts,
            credentials,
            authorization,
            mail,
            clock,
        )

    @Bean fun listAgencyMembers(
        work: AgencyUnitOfWork,
        access: com.diid.stayflow.agency.application.service.AgencyAccess,
        workspace: AgencyWorkspaceRepository,
        accounts: AgencyAccountRepository,
    ): com.diid.stayflow.agency.application.port.inbound.ListAgencyMembersUseCase =
        com.diid.stayflow.agency.application.service
            .ListAgencyMembersService(work, access, workspace, accounts)

    @Bean fun agencyMemberContexts(
        work: AgencyUnitOfWork,
        workspace: AgencyWorkspaceRepository,
        members: com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase,
    ): com.diid.stayflow.agency.application.port.inbound.ListAgencyMemberContextsUseCase =
        com.diid.stayflow.agency.application.service
            .ListAgencyMemberContextsService(work, workspace, members)

    @Bean fun agencyClientLifecycle(
        work: AgencyUnitOfWork,
        workspace: AgencyWorkspaceRepository,
        accounts: AgencyAccountRepository,
        assignments: AgencyAssignmentRepository,
        clock: Clock,
    ): AgencyClientLifecycleUseCase = AgencyClientLifecycleService(work, workspace, accounts, assignments, clock)

    @Bean fun agencyAssignmentRepository(jdbc: JdbcTemplate): AgencyAssignmentRepository =
        com.diid.stayflow.agency.adapter.outbound.persistence
            .JdbcAgencyAssignmentRepository(jdbc)

    @Bean fun agencyAssignments(
        work: AgencyUnitOfWork,
        identity: AgencyIdentity,
        workspace: AgencyWorkspaceRepository,
        accounts: AgencyAccountRepository,
        assignments: AgencyAssignmentRepository,
        clients: ReadAgencyClientContext,
        clock: Clock,
        permissions: AgencyAuthorization,
    ) = AgencyAssignmentsService(
        work,
        identity,
        workspace,
        accounts,
        assignments,
        clients,
        clock,
        permissions,
    )

    @Bean fun agencyWorkspaceMapper() =
        com.diid.stayflow.agency.adapter.inbound.web.mapper
            .AgencyWorkspaceWebMapper()

    @Bean fun agencyMemberContext(
        work: AgencyUnitOfWork,
        repository: AgencyWorkspaceRepository,
        accounts: AgencyAccountRepository,
    ): com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase =
        com.diid.stayflow.agency.application.service
            .ReadAgencyMemberContextService(work, repository, accounts)

    @Bean fun agencyWorkspaceRepository(jdbc: JdbcTemplate): AgencyWorkspaceRepository = JdbcAgencyWorkspaceRepository(jdbc)

    @Bean fun agencyWorkspaceService(
        work: AgencyUnitOfWork,
        identity: AgencyIdentity,
        repository: AgencyWorkspaceRepository,
        accounts: AgencyAccountRepository,
        credentials: AgencyCredentials,
        clock: Clock,
        permissions: AgencyAuthorization,
        team: com.diid.stayflow.agency.application.service.AgencyTeamAccess,
        handover: com.diid.stayflow.agency.application.service.AgencyMemberHandover,
    ) = AgencyWorkspaceService(work, identity, repository, accounts, credentials, clock, team, handover, permissions)
}
