package com.diid.stayflow.pmsautomation.infrastructure.config

import com.diid.stayflow.pmsautomation.adapter.outbound.persistence.JdbcNavigationRepository
import com.diid.stayflow.pmsautomation.application.port.inbound.ReadConfirmedRecipeUseCase
import com.diid.stayflow.pmsautomation.application.service.ReadConfirmedRecipeService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

/**
 * Property asks whether a hotel's reading recipe was confirmed on every PMS catalog import, so this read is wired
 * whether or not PMS automation runs: a confirmed recipe stays confirmed while the automation is switched off.
 */
@Configuration(proxyBeanMethods = false)
class PmsRecipeConfirmationConfiguration {
    @Bean fun readConfirmedRecipe(
        db: JdbcTemplate,
        manager: PlatformTransactionManager,
        mapper: ObjectMapper,
    ): ReadConfirmedRecipeUseCase = ReadConfirmedRecipeService(JdbcNavigationRepository(db, TransactionTemplate(manager), mapper))
}
