package com.diid.stayflow.communication.infrastructure.config
import com.diid.stayflow.communication.adapter.inbound.scheduling.CommunicationRuntimeSchedules
import com.diid.stayflow.communication.adapter.outbound.logging.LoggingVoiceJoinRejections
import com.diid.stayflow.communication.adapter.outbound.persistence.JdbcPttDeviceRepository
import com.diid.stayflow.communication.adapter.outbound.persistence.JdbcVoiceSessionRepository
import com.diid.stayflow.communication.adapter.outbound.push.ApplePttPushTransport
import com.diid.stayflow.communication.adapter.outbound.voice.LiveKitVoiceMedia
import com.diid.stayflow.communication.application.port.inbound.CloseVoiceChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.HeartbeatVoiceSessionUseCase
import com.diid.stayflow.communication.application.port.inbound.JoinVoiceChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.LeaveVoiceSessionUseCase
import com.diid.stayflow.communication.application.port.inbound.OpenVoiceChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadVoiceHistoryUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadVoiceParticipantsUseCase
import com.diid.stayflow.communication.application.port.inbound.ReceiveVoiceWebhookUseCase
import com.diid.stayflow.communication.application.port.inbound.ReconcileVoiceUseCase
import com.diid.stayflow.communication.application.port.inbound.SignalVoiceTransmissionUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaff
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffActivity
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.application.port.outbound.PttPushTransport
import com.diid.stayflow.communication.application.port.outbound.RuntimeTelemetry
import com.diid.stayflow.communication.application.port.outbound.VoiceJoinRejections
import com.diid.stayflow.communication.application.port.outbound.VoiceMedia
import com.diid.stayflow.communication.application.port.outbound.VoiceWakeCounter
import com.diid.stayflow.communication.application.port.outbound.VoiceWebhookVerification
import com.diid.stayflow.communication.application.service.ChannelAccessService
import com.diid.stayflow.communication.application.service.CloseVoiceChannelService
import com.diid.stayflow.communication.application.service.CommunicationBoundary
import com.diid.stayflow.communication.application.service.HeartbeatVoiceSessionService
import com.diid.stayflow.communication.application.service.JoinVoiceChannelService
import com.diid.stayflow.communication.application.service.LeaveVoiceSessionService
import com.diid.stayflow.communication.application.service.OpenVoiceChannelService
import com.diid.stayflow.communication.application.service.PttDeviceService
import com.diid.stayflow.communication.application.service.ReadVoiceHistoryService
import com.diid.stayflow.communication.application.service.ReadVoiceParticipantsService
import com.diid.stayflow.communication.application.service.ReceiveVoiceWebhookService
import com.diid.stayflow.communication.application.service.ReconcileVoiceService
import com.diid.stayflow.communication.application.service.SignalVoiceTransmissionService
import com.diid.stayflow.communication.application.service.VoiceAccessService
import com.diid.stayflow.communication.domain.port.outbound.ChannelMembershipRepository
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.PttDeviceRepository
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class CommunicationRuntimeConfiguration {
    @Bean
    fun pttDeviceRepository(jdbc: JdbcTemplate): PttDeviceRepository = JdbcPttDeviceRepository(jdbc)

    @Bean
    fun pttPushTransport(
        @Value("\${communication.voice.apple-ptt.enabled:false}") enabled: Boolean,
        @Value("\${communication.voice.apple-ptt.team-id:}") team: String,
        @Value("\${communication.voice.apple-ptt.key-id:}") key: String,
        @Value("\${communication.voice.apple-ptt.private-key-base64:}") privateKey: String,
        @Value("\${communication.voice.apple-ptt.bundle-id:com.diid.stayflow}") bundle: String,
        json: ObjectMapper,
        clock: Clock,
    ): PttPushTransport =
        ApplePttPushTransport(
            enabled,
            team,
            key,
            privateKey,
            bundle,
            json,
            clock,
        )

    @Bean
    fun pttDeviceService(
        access: VoiceAccessService,
        devices: PttDeviceRepository,
        staff: CommunicationStaff,
        transport: PttPushTransport,
        work: CommunicationUnitOfWork,
        clock: Clock,
    ) = PttDeviceService(
        access,
        devices,
        staff,
        transport,
        work,
        clock,
    )

    @Bean
    fun signalVoiceTransmissionUseCase(
        voice: VoiceAccessService,
        access: ChannelAccessService,
        devices: PttDeviceRepository,
        profiles: CommunicationProfiles,
        transport: PttPushTransport,
        work: CommunicationUnitOfWork,
        clock: Clock,
        wakeCounter: VoiceWakeCounter,
    ): SignalVoiceTransmissionUseCase =
        SignalVoiceTransmissionService(
            voice,
            access,
            devices,
            profiles,
            transport,
            work,
            clock,
            wakeCounter,
        )

    @Bean fun voiceSessionRepository(jdbc: JdbcTemplate): VoiceSessionRepository = JdbcVoiceSessionRepository(jdbc)

    @Bean fun liveKitVoiceMedia(
        @Value("\${communication.voice.livekit.url:}") url: String,
        @Value("\${communication.voice.livekit.api-key:}") key: String,
        @Value("\${communication.voice.livekit.api-secret:}") secret: String,
        @Value("\${communication.voice.livekit.internal-url:}") internalUrl: String,
        json: ObjectMapper,
        clock: Clock,
    ) = LiveKitVoiceMedia(url, key, secret, json, clock, internalUrl = internalUrl)

    @Bean fun voiceAccessService(
        channels: ChannelRepository,
        sessions: VoiceSessionRepository,
        access: ChannelAccessService,
        subscription: com.diid.stayflow.communication.application.port.outbound.CommunicationSubscription,
    ) = VoiceAccessService(channels, sessions, access, subscription)

    @Bean fun openVoiceChannelUseCase(
        channels: ChannelRepository,
        access: VoiceAccessService,
        work: CommunicationUnitOfWork,
        media: VoiceMedia,
        updates: CommunicationUpdates,
        boundary: CommunicationBoundary,
        clock: Clock,
        activity: CommunicationStaffActivity,
    ): OpenVoiceChannelUseCase = OpenVoiceChannelService(channels, access, work, media, updates, boundary, clock, activity)

    @Bean fun closeVoiceChannelUseCase(
        channels: ChannelRepository,
        sessions: VoiceSessionRepository,
        access: VoiceAccessService,
        work: CommunicationUnitOfWork,
        updates: CommunicationUpdates,
        boundary: CommunicationBoundary,
        clock: Clock,
        activity: CommunicationStaffActivity,
    ): CloseVoiceChannelUseCase = CloseVoiceChannelService(channels, sessions, access, work, updates, boundary, clock, activity)

    @Bean fun joinVoiceChannelUseCase(
        memberships: ChannelMembershipRepository,
        sessions: VoiceSessionRepository,
        access: VoiceAccessService,
        work: CommunicationUnitOfWork,
        media: VoiceMedia,
        updates: CommunicationUpdates,
        boundary: CommunicationBoundary,
        clock: Clock,
        rejections: VoiceJoinRejections,
        ptt: PttPushTransport,
        staff: CommunicationStaff,
    ): JoinVoiceChannelUseCase =
        JoinVoiceChannelService(sessions, access, work, media, updates, boundary, clock, memberships, rejections, ptt = ptt, staff = staff)

    @Bean fun leaveVoiceSessionUseCase(
        sessions: VoiceSessionRepository,
        access: VoiceAccessService,
        work: CommunicationUnitOfWork,
        updates: CommunicationUpdates,
        boundary: CommunicationBoundary,
        clock: Clock,
    ): LeaveVoiceSessionUseCase = LeaveVoiceSessionService(sessions, access, work, updates, boundary, clock)

    @Bean fun heartbeatVoiceSessionUseCase(
        sessions: VoiceSessionRepository,
        access: VoiceAccessService,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        clock: Clock,
    ): HeartbeatVoiceSessionUseCase = HeartbeatVoiceSessionService(sessions, access, work, boundary, clock)

    @Bean fun readVoiceParticipantsUseCase(
        sessions: VoiceSessionRepository,
        access: VoiceAccessService,
        profiles: CommunicationProfiles,
        channelAccess: ChannelAccessService,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        clock: Clock,
    ): ReadVoiceParticipantsUseCase = ReadVoiceParticipantsService(sessions, access, profiles, channelAccess, work, boundary, clock)

    @Bean fun readVoiceHistoryUseCase(
        sessions: VoiceSessionRepository,
        access: VoiceAccessService,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
    ): ReadVoiceHistoryUseCase = ReadVoiceHistoryService(sessions, access, work, boundary)

    @Bean fun voiceJoinRejections(): VoiceJoinRejections = LoggingVoiceJoinRejections()

    @Bean fun runtimeTelemetry(): RuntimeTelemetry =
        RuntimeTelemetry {
            stage,
            id,
            code,
            ->
            LoggerFactory.getLogger("CommunicationRuntime").warn("{} {} will retry: {}", stage, id, code)
        }

    @Bean fun communicationRuntimeScheduler() =
        org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler().apply {
            poolSize = 2
            setThreadNamePrefix("communication-scheduled-")
        }

    @Bean fun reconcileVoiceUseCase(
        sessions: VoiceSessionRepository,
        channels: ChannelRepository,
        access: ChannelAccessService,
        media: VoiceMedia,
        work: CommunicationUnitOfWork,
        clock: Clock,
        telemetry: RuntimeTelemetry,
    ) = ReconcileVoiceService(sessions, channels, access, media, work, clock, telemetry)

    @Bean fun receiveVoiceWebhookUseCase(
        verification: VoiceWebhookVerification,
        reconcile: ReconcileVoiceService,
    ): ReceiveVoiceWebhookUseCase = ReceiveVoiceWebhookService(verification, reconcile)

    @Bean fun runtimeWebMapper() =
        com.diid.stayflow.communication.adapter.inbound.web.mapper
            .RuntimeWebMapper()

    @Bean fun communicationRuntimeSchedules(
        voice: ReconcileVoiceUseCase,
        @Value("\${communication.runtime.scheduling-enabled:true}") enabled: Boolean,
    ) = CommunicationRuntimeSchedules(voice, enabled)
}
