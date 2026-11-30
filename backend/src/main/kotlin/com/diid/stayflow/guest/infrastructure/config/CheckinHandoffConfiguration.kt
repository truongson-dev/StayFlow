package com.diid.stayflow.guest.infrastructure.config

import com.diid.stayflow.guest.adapter.inbound.scheduling.CheckinHandoffHeartbeat
import com.diid.stayflow.guest.adapter.outbound.metrics.CheckinHandoffStreamMetrics
import com.diid.stayflow.guest.adapter.outbound.realtime.CheckinHandoffSseConnections
import com.diid.stayflow.guest.application.port.inbound.PulseCheckinHandoffsUseCase
import com.diid.stayflow.guest.application.port.outbound.CheckinHandoffConnections
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodations
import com.diid.stayflow.guest.application.port.outbound.GuestAuthorization
import com.diid.stayflow.guest.application.port.outbound.GuestCurrentActor
import com.diid.stayflow.guest.application.port.outbound.GuestStreamIdentity
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.service.CheckinHandoffAccess
import com.diid.stayflow.guest.application.service.CheckinHandoffStreamService
import com.diid.stayflow.guest.application.service.GuestBoundary
import com.diid.stayflow.guest.application.service.SendCheckinHandoffService
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class CheckinHandoffConfiguration {
    @Bean fun checkinHandoffConnections(): CheckinHandoffSseConnections = CheckinHandoffSseConnections()

    @Bean fun checkinHandoffStreamMetrics(connections: CheckinHandoffSseConnections) = CheckinHandoffStreamMetrics(connections)

    @Bean fun checkinHandoffAccess(
        authorization: GuestAuthorization,
        accommodations: GuestAccommodations,
    ) = CheckinHandoffAccess(authorization, accommodations)

    @Bean fun sendCheckinHandoff(
        work: GuestUnitOfWork,
        actors: GuestCurrentActor,
        access: CheckinHandoffAccess,
        groups: CheckinGroupRepository,
        identities: GuestIdentityRepository,
        connections: CheckinHandoffConnections,
        clock: Clock,
        boundary: GuestBoundary,
    ) = SendCheckinHandoffService(work, actors, access, groups, identities, connections, clock, boundary)

    @Bean fun checkinHandoffStreams(
        identity: GuestStreamIdentity,
        access: CheckinHandoffAccess,
        work: GuestUnitOfWork,
        boundary: GuestBoundary,
        connections: CheckinHandoffConnections,
    ) = CheckinHandoffStreamService(identity, access, work, boundary, connections)

    @Bean fun checkinHandoffHeartbeat(pulse: PulseCheckinHandoffsUseCase) = CheckinHandoffHeartbeat(pulse)
}
