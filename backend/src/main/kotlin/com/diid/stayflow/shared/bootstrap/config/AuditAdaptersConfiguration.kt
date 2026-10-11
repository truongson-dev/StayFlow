package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.audit.adapter.outbound.crosscontext.AuthenticationAuditActorNames
import com.diid.stayflow.audit.adapter.outbound.crosscontext.AuthorizationAuditAccessAdapter
import com.diid.stayflow.audit.application.port.outbound.AuditAccess
import com.diid.stayflow.audit.application.port.outbound.AuditActorNames
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class AuditAdaptersConfiguration {
    @Bean fun auditActorNames(actors: ReadActorContextUseCase): AuditActorNames = AuthenticationAuditActorNames(actors)

    @Bean fun auditAccess(
        identities: ReadCurrentIdentityUseCase,
        authorize: AuthorizeActionUseCase,
    ): AuditAccess = AuthorizationAuditAccessAdapter(identities, authorize)
}
