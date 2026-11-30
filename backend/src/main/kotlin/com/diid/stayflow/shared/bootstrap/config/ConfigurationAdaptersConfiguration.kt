package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.configuration.adapter.outbound.crosscontext.AuthenticationActionAdapter
import com.diid.stayflow.configuration.adapter.outbound.crosscontext.AuthenticationIdentityAdapter
import com.diid.stayflow.configuration.adapter.outbound.crosscontext.AuthorizationPermissionAdapter
import com.diid.stayflow.configuration.adapter.outbound.crosscontext.HotelConfigurationAuditAdapter
import com.diid.stayflow.configuration.adapter.outbound.crosscontext.PropertyContextAdapter
import com.diid.stayflow.configuration.adapter.outbound.crosscontext.TaskHousekeepingAdapter
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationActionVerification
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationAudit
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationAuthorization
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationHousekeeping
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationIdentity
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationProperties
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.task.application.port.inbound.HasHousekeepingInspectorUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class ConfigurationAdaptersConfiguration {
    @Bean fun configurationAudit(audit: RecordAuditEventUseCase): ConfigurationAudit = HotelConfigurationAuditAdapter(audit)

    @Bean fun configurationHousekeeping(inspectors: HasHousekeepingInspectorUseCase): ConfigurationHousekeeping =
        TaskHousekeepingAdapter(inspectors)

    @Bean fun configurationIdentity(identities: ReadCurrentIdentityUseCase): ConfigurationIdentity =
        AuthenticationIdentityAdapter(
            identities,
        )

    @Bean fun configurationAuthorization(
        authorize: AuthorizeActionUseCase,
        administrators: com.diid.stayflow.authorization.application.port.inbound.AuthorizeTenantAdministrationUseCase,
    ): ConfigurationAuthorization = AuthorizationPermissionAdapter(authorize, administrators)

    @Bean fun configurationProperties(properties: ReadAccommodationContextUseCase): ConfigurationProperties =
        PropertyContextAdapter(
            properties,
        )

    @Bean fun configurationActionVerification(
        request: RequestActionVerificationUseCase,
        consume: ConsumeActionVerificationUseCase,
    ): ConfigurationActionVerification = AuthenticationActionAdapter(request, consume)
}
