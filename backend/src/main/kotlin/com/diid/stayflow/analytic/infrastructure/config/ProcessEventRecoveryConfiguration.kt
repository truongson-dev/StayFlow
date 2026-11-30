package com.diid.stayflow.analytic.infrastructure.config

import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcProcessEventRetryRepository
import com.diid.stayflow.analytic.application.port.inbound.ListRejectedProcessEventsUseCase
import com.diid.stayflow.analytic.application.port.inbound.RetryRejectedProcessEventUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.port.outbound.ProcessEventWakeup
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ListRejectedProcessEventsService
import com.diid.stayflow.analytic.application.service.RetryRejectedProcessEventService
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRetryRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class ProcessEventRecoveryConfiguration {
    @Bean fun processEventRetryRepository(jdbc: JdbcTemplate): ProcessEventRetryRepository = JdbcProcessEventRetryRepository(jdbc)

    @Bean fun retryRejectedProcessEvent(
        identity: AnalyticIdentity,
        authorization: AnalyticAuthorization,
        work: AnalyticUnitOfWork,
        events: ProcessEventRepository,
        retries: ProcessEventRetryRepository,
        clock: Clock,
        wakeup: ProcessEventWakeup,
        boundary: AnalyticBoundary,
    ): RetryRejectedProcessEventUseCase =
        RetryRejectedProcessEventService(identity, authorization, work, events, retries, clock, wakeup, boundary)

    @Bean fun listRejectedProcessEvents(
        identity: AnalyticIdentity,
        authorization: AnalyticAuthorization,
        work: AnalyticUnitOfWork,
        events: ProcessEventRepository,
        boundary: AnalyticBoundary,
    ): ListRejectedProcessEventsUseCase = ListRejectedProcessEventsService(identity, authorization, work, events, boundary)
}
