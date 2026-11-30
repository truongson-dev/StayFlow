package com.diid.stayflow.configuration.infrastructure.config

import com.diid.stayflow.configuration.adapter.outbound.persistence.JdbcAppUpdatePolicies
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.service.AppUpdatePolicyService
import com.diid.stayflow.configuration.domain.port.outbound.AppUpdatePolicies
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.PropertySource
import org.springframework.jdbc.core.JdbcTemplate
import java.time.Clock

@Configuration(proxyBeanMethods = false)
@PropertySource("classpath:configuration.properties")
class AppUpdatePolicyConfiguration {
    @Bean
    fun appUpdatePolicies(jdbc: JdbcTemplate): AppUpdatePolicies = JdbcAppUpdatePolicies(jdbc)

    @Bean
    fun appUpdatePolicyService(
        policies: AppUpdatePolicies,
        work: ConfigurationUnitOfWork,
        clock: Clock,
        @Value("\${configuration.app-release.publish-token}") publishToken: String,
    ) = AppUpdatePolicyService(policies, work, clock, publishToken)
}
