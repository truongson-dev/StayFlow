package com.diid.stayflow.audit.infrastructure.config

import com.diid.stayflow.audit.adapter.outbound.persistence.JdbcAuditEventRepository
import com.diid.stayflow.audit.adapter.outbound.transaction.SpringAuditUnitOfWork
import com.diid.stayflow.audit.application.port.inbound.ReadAuditUseCase
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.audit.application.port.outbound.AuditAccess
import com.diid.stayflow.audit.application.port.outbound.AuditActorNames
import com.diid.stayflow.audit.application.port.outbound.AuditUnitOfWork
import com.diid.stayflow.audit.application.service.ReadAuditService
import com.diid.stayflow.audit.application.service.RecordAuditEventService
import com.diid.stayflow.audit.domain.port.outbound.AuditEventRepository
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class AuditBeans {
    @Bean fun auditWork(manager: PlatformTransactionManager): AuditUnitOfWork = SpringAuditUnitOfWork(manager)

    @Bean fun auditEvents(
        jdbc: NamedParameterJdbcTemplate,
        json: ObjectMapper,
    ): AuditEventRepository = JdbcAuditEventRepository(jdbc, json)

    @Bean fun recordAudit(
        work: AuditUnitOfWork,
        events: AuditEventRepository,
        clock: Clock,
        names: AuditActorNames,
    ): RecordAuditEventUseCase = RecordAuditEventService(work, events, clock, names)

    @Bean fun readAudit(
        access: AuditAccess,
        work: AuditUnitOfWork,
        events: AuditEventRepository,
    ): ReadAuditUseCase = ReadAuditService(access, work, events)
}
