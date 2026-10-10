package com.diid.stayflow.communication.infrastructure.config

import com.diid.stayflow.communication.adapter.outbound.persistence.JdbcAgencyConversationRepository
import com.diid.stayflow.communication.application.port.inbound.AgencyConversationUseCase
import com.diid.stayflow.communication.application.port.inbound.SubscribeAgencyConversationUseCase
import com.diid.stayflow.communication.application.port.outbound.AgencyConversationAccess
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSubscribers
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.application.port.outbound.MessageMediaStorage
import com.diid.stayflow.communication.application.service.AgencyConversationService
import com.diid.stayflow.communication.application.service.AgencyConversationStreamService
import com.diid.stayflow.communication.application.service.CommunicationBoundary
import com.diid.stayflow.communication.domain.port.outbound.AgencyConversationRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class AgencyConversationConfiguration {
    @Bean fun agencyConversationRepository(jdbc: JdbcTemplate): AgencyConversationRepository = JdbcAgencyConversationRepository(jdbc)

    @Bean fun agencyConversation(
        access: AgencyConversationAccess,
        messages: AgencyConversationRepository,
        storage: MessageMediaStorage,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        clock: Clock,
        updates: CommunicationUpdates,
    ): AgencyConversationUseCase = AgencyConversationService(access, messages, storage, work, boundary, clock, updates)

    @Bean fun agencyConversationStream(
        identity: CommunicationIdentity,
        access: AgencyConversationAccess,
        work: CommunicationUnitOfWork,
        boundary: CommunicationBoundary,
        subscribers: CommunicationStreamSubscribers,
    ): SubscribeAgencyConversationUseCase = AgencyConversationStreamService(identity, access, work, boundary, subscribers)
}
