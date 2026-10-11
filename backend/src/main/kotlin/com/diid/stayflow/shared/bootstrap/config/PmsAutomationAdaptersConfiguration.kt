package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.pmsautomation.adapter.outbound.crosscontext.NavigationAccessAdapter
import com.diid.stayflow.pmsautomation.application.port.outbound.NavigationAccess
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = ["stayflow.pmsautomation.enabled"], havingValue = "true")
class PmsAutomationAdaptersConfiguration {
    @Bean fun navigationAccess(
        identity: ReadCurrentIdentityUseCase,
        authorization: AuthorizeActionUseCase,
        property: ReadAccommodationPmsModeUseCase,
    ): NavigationAccess = NavigationAccessAdapter(identity, authorization, property)
}
