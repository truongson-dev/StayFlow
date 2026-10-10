package com.diid.stayflow.communication.infrastructure.config

import com.diid.stayflow.communication.adapter.outbound.media.FilesystemMessageMediaStorage
import com.diid.stayflow.communication.adapter.outbound.persistence.JdbcChannelMembershipRepository
import com.diid.stayflow.communication.adapter.outbound.persistence.JdbcChannelMessageMetrics
import com.diid.stayflow.communication.adapter.outbound.persistence.JpaChannelRepository
import com.diid.stayflow.communication.adapter.outbound.persistence.JpaMessageRepository
import com.diid.stayflow.communication.adapter.outbound.persistence.mapper.CommunicationPersistenceMapper
import com.diid.stayflow.communication.adapter.outbound.realtime.AfterCommitCommunicationUpdates
import com.diid.stayflow.communication.adapter.outbound.transaction.SpringCommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.inbound.ArchiveChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.ArchiveTaskChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.CreateChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.EditMessageUseCase
import com.diid.stayflow.communication.application.port.inbound.EnsureCheckoutChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.EnsureTaskChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.JoinChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.LeaveChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.ListChannelsUseCase
import com.diid.stayflow.communication.application.port.inbound.ListMessagesUseCase
import com.diid.stayflow.communication.application.port.inbound.ProvisionDefaultChannelsUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadChannelMembershipUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadChannelMessageNotificationPolicyUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadGuestPushTargetUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadMessageMediaUseCase
import com.diid.stayflow.communication.application.port.inbound.SendMessageUseCase
import com.diid.stayflow.communication.application.port.inbound.UpdateChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetrics
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageNotifications
import com.diid.stayflow.communication.application.port.outbound.ChatMessageCounter
import com.diid.stayflow.communication.application.port.outbound.CommunicationActorContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationCapabilities
import com.diid.stayflow.communication.application.port.outbound.CommunicationCheckoutContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationGuestMessageAlerts
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.CommunicationProperty
import com.diid.stayflow.communication.application.port.outbound.CommunicationReservation
import com.diid.stayflow.communication.application.port.outbound.CommunicationRoles
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaff
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffActivity
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamPublisher
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSubscribers
import com.diid.stayflow.communication.application.port.outbound.CommunicationTaskContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationTenantAdministration
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.application.port.outbound.GuestChannelMessageNotifications
import com.diid.stayflow.communication.application.port.outbound.MessageMediaStorage
import com.diid.stayflow.communication.application.service.ArchiveChannelService
import com.diid.stayflow.communication.application.service.ArchiveTaskChannelService
import com.diid.stayflow.communication.application.service.ChannelAccessService
import com.diid.stayflow.communication.application.service.ChannelMessageBroadcast
import com.diid.stayflow.communication.application.service.CommunicationAuthorizationService
import com.diid.stayflow.communication.application.service.CommunicationBoundary
import com.diid.stayflow.communication.application.service.CommunicationStreamService
import com.diid.stayflow.communication.application.service.CreateChannelService
import com.diid.stayflow.communication.application.service.EditMessageService
import com.diid.stayflow.communication.application.service.EnsureCheckoutChannelService
import com.diid.stayflow.communication.application.service.EnsureTaskChannelService
import com.diid.stayflow.communication.application.service.JoinChannelService
import com.diid.stayflow.communication.application.service.LeaveChannelService
import com.diid.stayflow.communication.application.service.ListChannelsService
import com.diid.stayflow.communication.application.service.ListMessagesService
import com.diid.stayflow.communication.application.service.ProvisionDefaultChannelsService
import com.diid.stayflow.communication.application.service.ReadChannelMembershipService
import com.diid.stayflow.communication.application.service.ReadChannelMessageNotificationPolicyService
import com.diid.stayflow.communication.application.service.ReadChannelService
import com.diid.stayflow.communication.application.service.ReadGuestPushTargetService
import com.diid.stayflow.communication.application.service.ReadMessageMediaService
import com.diid.stayflow.communication.application.service.ScopedChannelReader
import com.diid.stayflow.communication.application.service.SendMessageService
import com.diid.stayflow.communication.application.service.UpdateChannelService
import com.diid.stayflow.communication.domain.port.outbound.ChannelMembershipRepository
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.MessageRepository
import jakarta.persistence.EntityManager
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import java.nio.file.Path
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class CommunicationCoreConfiguration {
    @Bean fun communicationUnitOfWork(manager: PlatformTransactionManager): CommunicationUnitOfWork = SpringCommunicationUnitOfWork(manager)

    @Bean fun communicationBoundary() = CommunicationBoundary()

    @Bean fun communicationPersistenceMapper() = CommunicationPersistenceMapper()

    @Bean fun communicationChannels(
        entities: EntityManager,
        mapper: CommunicationPersistenceMapper,
    ): ChannelRepository = JpaChannelRepository(entities, mapper)

    @Bean fun communicationMessages(
        entities: EntityManager,
        mapper: CommunicationPersistenceMapper,
    ): MessageRepository = JpaMessageRepository(entities, mapper)

    @Bean fun communicationScopedChannels(channels: ChannelRepository) = ScopedChannelReader(channels)

    @Bean fun communicationAuthorization(
        actors: CommunicationActorContext,
        properties: CommunicationProperty,
        reservations: CommunicationReservation,
        staff: CommunicationStaff,
        capabilities: CommunicationCapabilities,
        roles: CommunicationRoles,
        clock: Clock,
        subscription: com.diid.stayflow.communication.application.port.outbound.CommunicationSubscription,
    ): CommunicationAuthorization =
        CommunicationAuthorizationService(actors, properties, reservations, staff, capabilities, roles, clock, subscription)

    @Bean fun communicationChannelAccess(
        authorization: CommunicationAuthorization,
        tasks: CommunicationTaskContext,
        checkouts: CommunicationCheckoutContext,
        administration: CommunicationTenantAdministration,
    ) = ChannelAccessService(authorization, tasks, checkouts = checkouts, administration = administration)

    @Bean fun communicationMedia(
        @Value("\${communication.media.root:./data/communication-media}") root: String,
        @Value("\${communication.media.max-bytes:26214400}") maxBytes: Long,
    ): MessageMediaStorage = FilesystemMessageMediaStorage(Path.of(root), maxBytes)

    @Bean fun communicationUpdates(publisher: CommunicationStreamPublisher): CommunicationUpdates =
        AfterCommitCommunicationUpdates(
            publisher,
        )

    @Bean fun communicationStreams(
        identity: CommunicationIdentity,
        scoped: ScopedChannelReader,
        access: ChannelAccessService,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        subscribers: CommunicationStreamSubscribers,
    ) = CommunicationStreamService(identity, scoped, access, work, boundary, subscribers)

    @Bean fun provisionDefaultChannels(
        channels: ChannelRepository,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        clock: Clock,
    ): ProvisionDefaultChannelsUseCase = ProvisionDefaultChannelsService(channels, work, boundary, clock)

    @Bean fun ensureCheckoutChannel(
        channels: ChannelRepository,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        clock: Clock,
    ): EnsureCheckoutChannelUseCase = EnsureCheckoutChannelService(channels, work, boundary, clock)

    @Bean fun ensureTaskChannel(
        channels: ChannelRepository,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        clock: Clock,
    ): EnsureTaskChannelUseCase = EnsureTaskChannelService(channels, work, boundary, clock)

    @Bean fun archiveTaskChannel(
        channels: ChannelRepository,
        work: CommunicationUnitOfWork,
        updates: CommunicationUpdates,
        boundary: CommunicationBoundary,
        clock: Clock,
    ): ArchiveTaskChannelUseCase = ArchiveTaskChannelService(channels, work, updates, boundary, clock)

    @Bean fun createCommunicationChannel(
        channels: ChannelRepository,
        authorization: CommunicationAuthorization,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        clock: Clock,
        activity: CommunicationStaffActivity,
    ): CreateChannelUseCase = CreateChannelService(channels, authorization, work, boundary, clock, activity)

    @Bean fun updateCommunicationChannel(
        channels: ChannelRepository,
        scoped: ScopedChannelReader,
        authorization: CommunicationAuthorization,
        work: CommunicationUnitOfWork,
        updates: CommunicationUpdates,
        boundary: CommunicationBoundary,
        clock: Clock,
        activity: CommunicationStaffActivity,
        metrics: ChannelMessageMetrics,
    ): UpdateChannelUseCase = UpdateChannelService(channels, scoped, authorization, work, updates, boundary, clock, activity, metrics)

    @Bean fun archiveCommunicationChannel(
        channels: ChannelRepository,
        scoped: ScopedChannelReader,
        authorization: CommunicationAuthorization,
        work: CommunicationUnitOfWork,
        updates: CommunicationUpdates,
        boundary: CommunicationBoundary,
        clock: Clock,
        activity: CommunicationStaffActivity,
        metrics: ChannelMessageMetrics,
    ): ArchiveChannelUseCase = ArchiveChannelService(channels, scoped, authorization, work, updates, boundary, clock, activity, metrics)

    @Bean fun readCommunicationChannel(
        scoped: ScopedChannelReader,
        access: ChannelAccessService,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        metrics: ChannelMessageMetrics,
    ): ReadChannelUseCase = ReadChannelService(scoped, access, work, boundary, metrics)

    @Bean fun listCommunicationChannels(
        channels: ChannelRepository,
        access: ChannelAccessService,
        authorization: CommunicationAuthorization,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        metrics: ChannelMessageMetrics,
        messages: MessageRepository,
        profiles: CommunicationProfiles,
    ): ListChannelsUseCase = ListChannelsService(channels, access, authorization, work, boundary, metrics, messages, profiles)

    @Bean fun sendCommunicationMessage(
        messages: MessageRepository,
        scoped: ScopedChannelReader,
        access: ChannelAccessService,
        storage: MessageMediaStorage,
        work: CommunicationUnitOfWork,
        updates: CommunicationUpdates,
        boundary: CommunicationBoundary,
        clock: Clock,
        notifications: ChannelMessageBroadcast,
        profiles: CommunicationProfiles,
        metrics: ChatMessageCounter,
    ): SendMessageUseCase =
        SendMessageService(messages, scoped, access, storage, work, updates, boundary, clock, notifications, profiles, metrics)

    @Bean fun editCommunicationMessage(
        messages: MessageRepository,
        scoped: ScopedChannelReader,
        access: ChannelAccessService,
        authorization: CommunicationAuthorization,
        work: CommunicationUnitOfWork,
        updates: CommunicationUpdates,
        boundary: CommunicationBoundary,
        clock: Clock,
        profiles: CommunicationProfiles,
    ): EditMessageUseCase = EditMessageService(messages, scoped, access, authorization, work, updates, boundary, clock, profiles)

    @Bean fun listCommunicationMessages(
        messages: MessageRepository,
        scoped: ScopedChannelReader,
        access: ChannelAccessService,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        profiles: CommunicationProfiles,
    ): ListMessagesUseCase = ListMessagesService(messages, scoped, access, work, boundary, profiles)

    @Bean fun readCommunicationMessageMedia(
        messages: MessageRepository,
        scoped: ScopedChannelReader,
        access: ChannelAccessService,
        storage: MessageMediaStorage,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
    ): ReadMessageMediaUseCase = ReadMessageMediaService(messages, scoped, access, storage, work, boundary)

    @Bean fun readGuestPushTarget(
        channels: ChannelRepository,
        messages: MessageRepository,
        access: ChannelAccessService,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
    ): ReadGuestPushTargetUseCase = ReadGuestPushTargetService(channels, messages, access, work, boundary)

    @Bean fun channelMembershipRepository(jdbc: JdbcTemplate): ChannelMembershipRepository = JdbcChannelMembershipRepository(jdbc)

    @Bean fun channelMessageMetrics(jdbc: JdbcTemplate): ChannelMessageMetrics = JdbcChannelMessageMetrics(jdbc)

    @Bean fun channelMessageBroadcast(
        memberships: ChannelMembershipRepository,
        access: ChannelAccessService,
        notifications: ChannelMessageNotifications,
        profiles: CommunicationProfiles,
        alerts: CommunicationGuestMessageAlerts,
        guestNotifications: GuestChannelMessageNotifications,
    ) = ChannelMessageBroadcast(memberships, access, notifications, profiles, alerts, guestNotifications = guestNotifications)

    @Bean fun joinChannel(
        memberships: ChannelMembershipRepository,
        scoped: ScopedChannelReader,
        access: ChannelAccessService,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        clock: Clock,
    ): JoinChannelUseCase = JoinChannelService(memberships, scoped, access, work, boundary, clock)

    @Bean fun leaveChannel(
        memberships: ChannelMembershipRepository,
        scoped: ScopedChannelReader,
        access: ChannelAccessService,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        clock: Clock,
    ): LeaveChannelUseCase = LeaveChannelService(memberships, scoped, access, work, boundary, clock)

    @Bean fun readChannelMembership(
        memberships: ChannelMembershipRepository,
        scoped: ScopedChannelReader,
        access: ChannelAccessService,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        clock: Clock,
    ): ReadChannelMembershipUseCase = ReadChannelMembershipService(memberships, scoped, access, work, boundary, clock)

    @Bean fun readChannelMessageNotificationPolicy(
        memberships: ChannelMembershipRepository,
        channels: ChannelRepository,
        messages: MessageRepository,
        access: ChannelAccessService,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
    ): ReadChannelMessageNotificationPolicyUseCase =
        ReadChannelMessageNotificationPolicyService(memberships, channels, messages, access, work, boundary)
}
