package com.diid.stayflow.authentication.infrastructure.config

import com.diid.stayflow.authentication.adapter.outbound.persistence.JdbcUserOnboarding
import com.diid.stayflow.authentication.application.port.inbound.UserOnboardingUseCase
import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity
import com.diid.stayflow.authentication.application.port.outbound.UserOnboarding
import com.diid.stayflow.authentication.application.service.UserOnboardingService
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class UserOnboardingConfiguration {
    @Bean
    fun userOnboarding(jdbc: JdbcTemplate): UserOnboarding = JdbcUserOnboarding(jdbc)

    @Bean
    fun userOnboardingUseCase(
        identity: CurrentIdentity,
        onboarding: UserOnboarding,
        clock: Clock,
    ): UserOnboardingUseCase = UserOnboardingService(identity, onboarding, clock)
}
