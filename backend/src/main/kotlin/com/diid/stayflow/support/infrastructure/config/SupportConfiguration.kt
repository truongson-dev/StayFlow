package com.diid.stayflow.support.infrastructure.config

import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailLayout
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import com.diid.stayflow.shared.infrastructure.mail.MailSettings
import com.diid.stayflow.support.adapter.outbound.captcha.GoogleRecaptchaVerifier
import com.diid.stayflow.support.adapter.outbound.email.EmailSupportTicketFollowUpMail
import com.diid.stayflow.support.adapter.outbound.email.EmailSupportTicketMail
import com.diid.stayflow.support.adapter.outbound.email.EmailTrialRequestMail
import com.diid.stayflow.support.adapter.outbound.email.SupportTicketMailContents
import com.diid.stayflow.support.adapter.outbound.email.TrialRequestMailContents
import com.diid.stayflow.support.adapter.outbound.persistence.JpaSupportTicketRepository
import com.diid.stayflow.support.adapter.outbound.persistence.JpaTrialRequestRepository
import com.diid.stayflow.support.adapter.outbound.persistence.mapper.SupportPersistenceMapper
import com.diid.stayflow.support.adapter.outbound.persistence.mapper.TrialRequestPersistenceMapper
import com.diid.stayflow.support.adapter.outbound.transaction.SpringSupportUnitOfWork
import com.diid.stayflow.support.application.port.inbound.ChangeSupportTicketStatusUseCase
import com.diid.stayflow.support.application.port.inbound.ChangeTrialRequestStatusUseCase
import com.diid.stayflow.support.application.port.inbound.ClaimTrialRequestUseCase
import com.diid.stayflow.support.application.port.inbound.CountOpenSupportTicketsUseCase
import com.diid.stayflow.support.application.port.inbound.DownloadSupportAttachmentUseCase
import com.diid.stayflow.support.application.port.inbound.ListAgencyTicketsUseCase
import com.diid.stayflow.support.application.port.inbound.ListSupportAttachmentsUseCase
import com.diid.stayflow.support.application.port.inbound.ListSupportInboxUseCase
import com.diid.stayflow.support.application.port.inbound.ListSupportMessagesUseCase
import com.diid.stayflow.support.application.port.inbound.ListSupportTicketsUseCase
import com.diid.stayflow.support.application.port.inbound.ListTrialRequestsUseCase
import com.diid.stayflow.support.application.port.inbound.OpenAgencyTicketUseCase
import com.diid.stayflow.support.application.port.inbound.OpenSupportTicketUseCase
import com.diid.stayflow.support.application.port.inbound.ReadSupportTicketUseCase
import com.diid.stayflow.support.application.port.inbound.ReleaseTrialRequestUseCase
import com.diid.stayflow.support.application.port.inbound.ReplySupportTicketUseCase
import com.diid.stayflow.support.application.port.inbound.SubmitTrialRequestUseCase
import com.diid.stayflow.support.application.port.inbound.TransferSupportTicketUseCase
import com.diid.stayflow.support.application.port.inbound.UploadSupportAttachmentsUseCase
import com.diid.stayflow.support.application.port.outbound.SupportAccommodations
import com.diid.stayflow.support.application.port.outbound.SupportAdminInbox
import com.diid.stayflow.support.application.port.outbound.SupportAdmins
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.port.outbound.SupportAgencyInbox
import com.diid.stayflow.support.application.port.outbound.SupportAuthorization
import com.diid.stayflow.support.application.port.outbound.SupportIdentity
import com.diid.stayflow.support.application.port.outbound.SupportMediaStorage
import com.diid.stayflow.support.application.port.outbound.SupportOwnerInbox
import com.diid.stayflow.support.application.port.outbound.SupportOwners
import com.diid.stayflow.support.application.port.outbound.SupportSenders
import com.diid.stayflow.support.application.port.outbound.SupportSubscription
import com.diid.stayflow.support.application.port.outbound.SupportTicketFollowUpMail
import com.diid.stayflow.support.application.port.outbound.SupportTicketMail
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.port.outbound.TrialAgencyAssignments
import com.diid.stayflow.support.application.port.outbound.TrialRequestCaptcha
import com.diid.stayflow.support.application.port.outbound.TrialRequestMail
import com.diid.stayflow.support.application.service.ChangeSupportTicketStatusService
import com.diid.stayflow.support.application.service.ChangeTrialRequestStatusService
import com.diid.stayflow.support.application.service.ClaimTrialRequestService
import com.diid.stayflow.support.application.service.CountOpenSupportTicketsService
import com.diid.stayflow.support.application.service.DownloadSupportAttachmentService
import com.diid.stayflow.support.application.service.ListAgencyTicketsService
import com.diid.stayflow.support.application.service.ListSupportAttachmentsService
import com.diid.stayflow.support.application.service.ListSupportInboxService
import com.diid.stayflow.support.application.service.ListSupportMessagesService
import com.diid.stayflow.support.application.service.ListSupportTicketsService
import com.diid.stayflow.support.application.service.ListTrialRequestsService
import com.diid.stayflow.support.application.service.OpenAgencyTicketService
import com.diid.stayflow.support.application.service.OpenSupportTicketService
import com.diid.stayflow.support.application.service.ReadSupportTicketService
import com.diid.stayflow.support.application.service.ReleaseTrialRequestService
import com.diid.stayflow.support.application.service.ReplySupportTicketService
import com.diid.stayflow.support.application.service.SubmitTrialRequestService
import com.diid.stayflow.support.application.service.SupportAccess
import com.diid.stayflow.support.application.service.SupportAdminNotices
import com.diid.stayflow.support.application.service.SupportAgencyNotices
import com.diid.stayflow.support.application.service.SupportOwnerNotices
import com.diid.stayflow.support.application.service.SupportTicketNotices
import com.diid.stayflow.support.application.service.TransferSupportTicketService
import com.diid.stayflow.support.application.service.TrialRequestAccess
import com.diid.stayflow.support.application.service.TrialRequestResults
import com.diid.stayflow.support.application.service.UploadSupportAttachmentsService
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository
import com.diid.stayflow.support.domain.port.outbound.TrialRequestRepository
import com.diid.stayflow.support.domain.service.SupportAccessPolicy
import com.diid.stayflow.support.domain.service.TrialRequestPolicy
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.persistence.EntityManager
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.MessageSource
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.PropertySource
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
@PropertySource("classpath:support.properties")
class SupportConfiguration {
    @Bean fun readVisibleTrialIds(
        work: SupportUnitOfWork,
        access: TrialRequestAccess,
        requests: TrialRequestRepository,
    ): com.diid.stayflow.support.application.port.inbound.ReadVisibleTrialIdsUseCase =
        com.diid.stayflow.support.application.service
            .ReadVisibleTrialIdsService(work, access, requests)

    @Bean fun readTrialAgencyContext(
        work: SupportUnitOfWork,
        requests: com.diid.stayflow.support.domain.port.outbound.TrialRequestRepository,
    ): com.diid.stayflow.support.application.port.inbound.ReadTrialAgencyContextUseCase =
        com.diid.stayflow.support.application.service
            .ReadTrialAgencyContextService(work, requests)

    @Bean fun supportWebMapper() =
        com.diid.stayflow.support.adapter.inbound.web.mapper
            .SupportWebMapper()

    @Bean fun trialRequestWebMapper() =
        com.diid.stayflow.support.adapter.inbound.web.mapper
            .TrialRequestWebMapper()

    @Bean fun listSupportInbox(
        work: SupportUnitOfWork,
        identity: SupportIdentity,
        tickets: SupportTicketRepository,
        access: SupportAccess,
    ): ListSupportInboxUseCase = ListSupportInboxService(work, identity, tickets, access)

    @Bean fun countOpenSupportTickets(
        work: SupportUnitOfWork,
        identity: SupportIdentity,
        tickets: SupportTicketRepository,
        access: SupportAccess,
    ): CountOpenSupportTicketsUseCase = CountOpenSupportTicketsService(work, identity, tickets, access)

    @Bean fun supportUnitOfWork(manager: PlatformTransactionManager): SupportUnitOfWork = SpringSupportUnitOfWork(manager)

    @Bean fun supportRepository(em: EntityManager): SupportTicketRepository = JpaSupportTicketRepository(em, SupportPersistenceMapper())

    @Bean fun supportAccess(
        identity: SupportIdentity,
        properties: SupportAccommodations,
        tickets: SupportTicketRepository,
        authorization: SupportAuthorization,
        senders: SupportSenders,
        subscription: SupportSubscription,
    ) = SupportAccess(identity, properties, tickets, SupportAccessPolicy(), authorization, senders, subscription)

    @Bean fun supportAgencyNotices(inbox: SupportAgencyInbox) = SupportAgencyNotices(inbox)

    @Bean fun supportAdminNotices(
        inbox: SupportAdminInbox,
        admins: SupportAdmins,
    ) = SupportAdminNotices(inbox, admins)

    @Bean fun supportOwnerNotices(
        inbox: SupportOwnerInbox,
        agencies: SupportAgencies,
    ) = SupportOwnerNotices(inbox, agencies)

    @Bean fun supportTicketNotices(
        agency: SupportAgencyNotices,
        admin: SupportAdminNotices,
        owner: SupportOwnerNotices,
        agencies: SupportAgencies,
        admins: SupportAdmins,
        mail: SupportTicketMail,
        owners: SupportOwners,
        followUp: SupportTicketFollowUpMail,
    ) = SupportTicketNotices(agency, admin, owner, agencies, admins, mail, owners, followUp)

    @Bean fun supportTicketFollowUpMail(
        mailer: AfterCommitMailer,
        notices: MailNotices,
    ): SupportTicketFollowUpMail = EmailSupportTicketFollowUpMail(mailer, notices)

    @Bean fun openSupportTicket(
        work: SupportUnitOfWork,
        access: SupportAccess,
        tickets: SupportTicketRepository,
        notices: SupportTicketNotices,
        clock: Clock,
    ): OpenSupportTicketUseCase = OpenSupportTicketService(work, access, tickets, notices, clock)

    @Bean fun openAgencyTicket(
        work: SupportUnitOfWork,
        access: SupportAccess,
        tickets: SupportTicketRepository,
        agencies: SupportAgencies,
        notices: SupportTicketNotices,
        clock: Clock,
    ): OpenAgencyTicketUseCase = OpenAgencyTicketService(work, access, tickets, agencies, notices, clock)

    @Bean fun listAgencyTickets(
        work: SupportUnitOfWork,
        access: SupportAccess,
        tickets: SupportTicketRepository,
    ): ListAgencyTicketsUseCase = ListAgencyTicketsService(work, access, tickets)

    @Bean fun replySupportTicket(
        work: SupportUnitOfWork,
        access: SupportAccess,
        tickets: SupportTicketRepository,
        notices: SupportTicketNotices,
        clock: Clock,
    ): ReplySupportTicketUseCase = ReplySupportTicketService(work, access, tickets, notices, clock)

    @Bean fun changeSupportTicketStatus(
        work: SupportUnitOfWork,
        access: SupportAccess,
        tickets: SupportTicketRepository,
        notices: SupportTicketNotices,
        clock: Clock,
    ): ChangeSupportTicketStatusUseCase = ChangeSupportTicketStatusService(work, access, tickets, notices, clock)

    @Bean fun transferSupportTicket(
        work: SupportUnitOfWork,
        access: SupportAccess,
        tickets: SupportTicketRepository,
        notices: SupportTicketNotices,
        clock: Clock,
    ): TransferSupportTicketUseCase = TransferSupportTicketService(work, access, tickets, notices, clock)

    @Bean fun readSupportTicket(
        work: SupportUnitOfWork,
        access: SupportAccess,
        tickets: SupportTicketRepository,
        clock: Clock,
    ): ReadSupportTicketUseCase = ReadSupportTicketService(work, access, tickets, clock)

    @Bean fun listSupportTickets(
        work: SupportUnitOfWork,
        access: SupportAccess,
        tickets: SupportTicketRepository,
        clock: Clock,
    ): ListSupportTicketsUseCase = ListSupportTicketsService(work, access, tickets, clock)

    @Bean fun listSupportMessages(
        work: SupportUnitOfWork,
        access: SupportAccess,
        tickets: SupportTicketRepository,
    ): ListSupportMessagesUseCase = ListSupportMessagesService(work, access, tickets)

    @Bean fun supportAttachmentMapper() =
        com.diid.stayflow.support.adapter.inbound.web.mapper
            .SupportAttachmentWebMapper()

    @Bean fun supportAttachments(em: EntityManager): com.diid.stayflow.support.domain.port.outbound.SupportAttachmentRepository =
        com.diid.stayflow.support.adapter.outbound.persistence.JpaSupportAttachmentRepository(
            em,
            com.diid.stayflow.support.adapter.outbound.persistence.mapper
                .SupportAttachmentPersistenceMapper(),
        )

    @Bean fun supportMedia(
        @org.springframework.beans.factory.annotation.Value("\${support.media.root:data/support-media}") root: String,
    ): SupportMediaStorage =
        com.diid.stayflow.support.adapter.outbound.media
            .FilesystemSupportMediaStorage(
                java.nio.file.Path
                    .of(root),
            )

    @Bean fun uploadSupportAttachments(
        work: SupportUnitOfWork,
        access: SupportAccess,
        attachments: com.diid.stayflow.support.domain.port.outbound.SupportAttachmentRepository,
        media: SupportMediaStorage,
        clock: Clock,
    ): UploadSupportAttachmentsUseCase = UploadSupportAttachmentsService(work, access, attachments, media, clock)

    @Bean fun listSupportAttachments(
        work: SupportUnitOfWork,
        access: SupportAccess,
        attachments: com.diid.stayflow.support.domain.port.outbound.SupportAttachmentRepository,
    ): ListSupportAttachmentsUseCase = ListSupportAttachmentsService(work, access, attachments)

    @Bean fun downloadSupportAttachment(
        work: SupportUnitOfWork,
        access: SupportAccess,
        attachments: com.diid.stayflow.support.domain.port.outbound.SupportAttachmentRepository,
        media: SupportMediaStorage,
    ): DownloadSupportAttachmentUseCase = DownloadSupportAttachmentService(work, access, attachments, media)

    @Bean fun trialRequestRepository(em: EntityManager): TrialRequestRepository =
        JpaTrialRequestRepository(
            em,
            TrialRequestPersistenceMapper(),
        )

    @Bean fun trialRequestAccess(
        identity: SupportIdentity,
        requests: TrialRequestRepository,
        authorization: SupportAuthorization,
    ) = TrialRequestAccess(identity, requests, TrialRequestPolicy(), authorization)

    @Bean fun trialRequestResults(agencies: SupportAgencies) = TrialRequestResults(agencies, TrialRequestPolicy())

    @Bean fun trialRequestCaptcha(
        @Value("\${support.trial-request.captcha.secret}") secret: String,
        @Value("\${support.trial-request.captcha.allowed-hostnames}") hostnames: String,
        @Value("\${support.trial-request.captcha.minimum-score}") minimumScore: Double,
        json: ObjectMapper,
    ): TrialRequestCaptcha =
        GoogleRecaptchaVerifier(
            secret.trim(),
            hostnames
                .split(',')
                .map { it.trim().lowercase() }
                .filter { it.isNotEmpty() }
                .toSet(),
            minimumScore,
            json,
        )

    @Bean fun trialRequestMail(
        mailer: AfterCommitMailer,
        settings: MailSettings,
        messages: MessageSource,
        layout: MailLayout,
    ): TrialRequestMail =
        EmailTrialRequestMail(
            mailer,
            TrialRequestMailContents(messages, settings.console.toString(), settings.website.toString()),
            layout,
        )

    @Bean fun supportTicketMail(
        mailer: AfterCommitMailer,
        settings: MailSettings,
        messages: MessageSource,
        layout: MailLayout,
    ): SupportTicketMail =
        EmailSupportTicketMail(
            mailer,
            SupportTicketMailContents(
                messages,
                settings.console.toString(),
                settings.adminConsole.toString(),
                settings.website.toString(),
            ),
            layout,
        )

    @Bean fun submitTrialRequest(
        work: SupportUnitOfWork,
        requests: TrialRequestRepository,
        clock: Clock,
        agencies: SupportAgencies,
        mail: TrialRequestMail,
        captcha: TrialRequestCaptcha,
        notices: SupportAgencyNotices,
    ): SubmitTrialRequestUseCase = SubmitTrialRequestService(work, requests, clock, agencies, mail, captcha, notices)

    @Bean fun listTrialRequests(
        work: SupportUnitOfWork,
        access: TrialRequestAccess,
        requests: TrialRequestRepository,
        results: TrialRequestResults,
    ): ListTrialRequestsUseCase = ListTrialRequestsService(work, access, requests, results)

    @Bean fun claimTrialRequest(
        work: SupportUnitOfWork,
        access: TrialRequestAccess,
        requests: TrialRequestRepository,
        results: TrialRequestResults,
        clock: Clock,
        agencies: SupportAgencies,
        mail: TrialRequestMail,
        assignments: TrialAgencyAssignments,
    ): ClaimTrialRequestUseCase = ClaimTrialRequestService(work, access, requests, results, clock, agencies, mail, assignments)

    @Bean fun changeTrialRequestStatus(
        work: SupportUnitOfWork,
        access: TrialRequestAccess,
        requests: TrialRequestRepository,
        results: TrialRequestResults,
        agencies: SupportAgencies,
        mail: TrialRequestMail,
        clock: Clock,
    ): ChangeTrialRequestStatusUseCase = ChangeTrialRequestStatusService(work, access, requests, results, agencies, mail, clock)

    @Bean fun releaseTrialRequest(
        work: SupportUnitOfWork,
        access: TrialRequestAccess,
        requests: TrialRequestRepository,
        results: TrialRequestResults,
        agencies: SupportAgencies,
        notices: SupportAgencyNotices,
        clock: Clock,
        assignments: TrialAgencyAssignments,
        mail: TrialRequestMail,
    ): ReleaseTrialRequestUseCase = ReleaseTrialRequestService(work, access, requests, results, agencies, notices, clock, assignments, mail)
}
