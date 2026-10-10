package com.diid.stayflow.pmsautomation.infrastructure.config

import com.diid.stayflow.pmsautomation.adapter.outbound.ai.JevNavigationModel
import com.diid.stayflow.pmsautomation.adapter.outbound.ai.OpenRouterNavigationDescriptionModel
import com.diid.stayflow.pmsautomation.adapter.outbound.persistence.JdbcNavigationRepository
import com.diid.stayflow.pmsautomation.application.port.inbound.NavigationRecipeUseCase
import com.diid.stayflow.pmsautomation.application.port.inbound.NavigationUseCase
import com.diid.stayflow.pmsautomation.application.port.inbound.PurgeNavigationHistoryUseCase
import com.diid.stayflow.pmsautomation.application.port.outbound.NavigationAccess
import com.diid.stayflow.pmsautomation.application.service.NavigationRecipeService
import com.diid.stayflow.pmsautomation.application.service.NavigationService
import com.diid.stayflow.pmsautomation.application.service.PurgeNavigationHistoryService
import com.diid.stayflow.pmsautomation.domain.model.NavigationLimits
import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterClient
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Duration

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = ["stayflow.pmsautomation.enabled"], havingValue = "true")
class PmsAutomationConfiguration {
    @Bean fun navigationService(
        access: NavigationAccess,
        db: JdbcTemplate,
        manager: PlatformTransactionManager,
        mapper: ObjectMapper,
        clock: Clock,
        openRouter: OpenRouterClient,
        @Value("\${stayflow.pmsautomation.jev-model:jev-latest}") jevModel: String,
        @Value("\${stayflow.pmsautomation.description-model:deepseek/deepseek-v4.1-flash-1017}") descriptionModel: String,
        @Value("\${stayflow.pmsautomation.max-steps:80}") steps: Int,
        @Value("\${stayflow.pmsautomation.max-model-calls:300}") calls: Int,
        @Value("\${stayflow.pmsautomation.max-duration-ms:600000}") duration: Long,
        @Value("\${stayflow.pmsautomation.max-observations:300}") observations: Int,
        @Value("\${stayflow.pmsautomation.max-context-chars:32000}") context: Int,
        @Value("\${stayflow.pmsautomation.record-steps:3}") recordSteps: Int,
        @Value("\${stayflow.pmsautomation.max-run-steps:400}") runSteps: Int,
        @Value("\${stayflow.pmsautomation.guard-threshold:0.90}") guard: Double,
        @Value("\${stayflow.pmsautomation.hover-guard-threshold:0.75}") hoverGuard: Double,
        @Value("\${stayflow.pmsautomation.record-row-guard-threshold:0.75}") recordRowGuard: Double,
        @Value("\${stayflow.pmsautomation.judgment-threshold:0.85}") judgment: Double,
        @Value("\${stayflow.pmsautomation.choice-threshold:0.65}") choice: Double,
        @Value("\${stayflow.pmsautomation.lead-floor:0.15}") leadFloor: Double,
        @Value("\${stayflow.pmsautomation.ticket-ttl-ms:180000}") ticketTtl: Long,
    ): NavigationUseCase =
        NavigationService(
            access,
            navigationRepository(db, manager, mapper),
            JevNavigationModel(openRouter, jevModel, guard, hoverGuard, recordRowGuard, judgment, choice, leadFloor),
            OpenRouterNavigationDescriptionModel(openRouter, descriptionModel),
            clock,
            NavigationLimits(steps, calls, duration, observations, context, recordSteps, runSteps),
            Duration.ofMillis(ticketTtl),
        )

    @Bean fun navigationRecipes(
        access: NavigationAccess,
        db: JdbcTemplate,
        manager: PlatformTransactionManager,
        mapper: ObjectMapper,
    ): NavigationRecipeUseCase = NavigationRecipeService(access, navigationRepository(db, manager, mapper))

    @Bean fun purgeNavigationHistory(
        db: JdbcTemplate,
        manager: PlatformTransactionManager,
        mapper: ObjectMapper,
        clock: Clock,
        @Value("\${stayflow.pmsautomation.retention-days:30}") days: Long,
    ): PurgeNavigationHistoryUseCase =
        PurgeNavigationHistoryService(navigationRepository(db, manager, mapper), clock, Duration.ofDays(days))

    private fun navigationRepository(
        db: JdbcTemplate,
        manager: PlatformTransactionManager,
        mapper: ObjectMapper,
    ) = JdbcNavigationRepository(db, TransactionTemplate(manager), mapper)
}
