package com.diid.stayflow.configuration.infrastructure.config

import com.diid.stayflow.configuration.adapter.outbound.persistence.JpaConfigurationRepository
import com.diid.stayflow.configuration.adapter.outbound.transaction.SpringConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationActionVerification
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationAudit
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationAuthorization
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationHousekeeping
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationProperties
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.service.ConfigurationAccess
import com.diid.stayflow.configuration.application.service.ConfigurationWorkflow
import com.diid.stayflow.configuration.application.service.CreateConfigurationService
import com.diid.stayflow.configuration.application.service.DeleteConfigurationService
import com.diid.stayflow.configuration.application.service.ListConfigurationsService
import com.diid.stayflow.configuration.application.service.ReadConfigurationCatalogService
import com.diid.stayflow.configuration.application.service.ReadConfigurationService
import com.diid.stayflow.configuration.application.service.ReadHousekeepingConfigurationService
import com.diid.stayflow.configuration.application.service.ReadPmsPoliciesService
import com.diid.stayflow.configuration.application.service.ReadProcessMonitoringConfigurationService
import com.diid.stayflow.configuration.application.service.ReadTaskSlaConfigurationService
import com.diid.stayflow.configuration.application.service.RequestCreateConfigurationChallengeService
import com.diid.stayflow.configuration.application.service.RequestDeleteConfigurationChallengeService
import com.diid.stayflow.configuration.application.service.RequestUpdateConfigurationChallengeService
import com.diid.stayflow.configuration.application.service.UpdateConfigurationService
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository
import com.diid.stayflow.configuration.domain.service.ConfigurationAccessPolicy
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.persistence.EntityManager
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class ConfigurationBeans {
    @Bean fun readProcessMonitoringConfiguration(
        work: ConfigurationUnitOfWork,
        repository: ConfigurationRepository,
    ) = ReadProcessMonitoringConfigurationService(work, repository)

    @Bean fun readHousekeepingConfiguration(
        work: ConfigurationUnitOfWork,
        repository: ConfigurationRepository,
    ) = ReadHousekeepingConfigurationService(work, repository)

    @Bean fun jpaConfigurationRepository(
        entityManager: EntityManager,
        json: ObjectMapper,
    ): ConfigurationRepository = JpaConfigurationRepository(entityManager, json)

    @Bean fun configurationUnitOfWork(manager: PlatformTransactionManager): ConfigurationUnitOfWork = SpringConfigurationUnitOfWork(manager)

    @Bean fun readTaskSlaConfiguration(
        work: ConfigurationUnitOfWork,
        repository: ConfigurationRepository,
    ) = ReadTaskSlaConfigurationService(work, repository)

    @Bean fun readPmsPolicies(
        work: ConfigurationUnitOfWork,
        repository: ConfigurationRepository,
    ) = ReadPmsPoliciesService(work, repository)

    @Bean fun configurationAccess(
        authorization: ConfigurationAuthorization,
        properties: ConfigurationProperties,
    ) = ConfigurationAccess(authorization, properties, ConfigurationAccessPolicy())

    @Bean fun configurationWorkflow(
        work: ConfigurationUnitOfWork,
        repository: ConfigurationRepository,
        access: ConfigurationAccess,
        verification: ConfigurationActionVerification,
        clock: Clock,
        housekeeping: ConfigurationHousekeeping,
        audit: ConfigurationAudit,
    ) = ConfigurationWorkflow(work, repository, access, verification, clock, housekeeping, audit)

    @Bean fun readConfiguration(workflow: ConfigurationWorkflow) = ReadConfigurationService(workflow)

    @Bean fun listConfigurations(workflow: ConfigurationWorkflow) = ListConfigurationsService(workflow)

    @Bean fun readConfigurationCatalog(workflow: ConfigurationWorkflow) = ReadConfigurationCatalogService(workflow)

    @Bean fun createConfiguration(workflow: ConfigurationWorkflow) = CreateConfigurationService(workflow)

    @Bean fun requestCreateConfigurationChallenge(workflow: ConfigurationWorkflow) = RequestCreateConfigurationChallengeService(workflow)

    @Bean fun updateConfiguration(workflow: ConfigurationWorkflow) = UpdateConfigurationService(workflow)

    @Bean fun requestUpdateConfigurationChallenge(workflow: ConfigurationWorkflow) = RequestUpdateConfigurationChallengeService(workflow)

    @Bean fun deleteConfiguration(workflow: ConfigurationWorkflow) = DeleteConfigurationService(workflow)

    @Bean fun requestDeleteConfigurationChallenge(workflow: ConfigurationWorkflow) = RequestDeleteConfigurationChallengeService(workflow)
}
