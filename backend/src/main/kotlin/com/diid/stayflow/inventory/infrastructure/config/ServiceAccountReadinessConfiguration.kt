package com.diid.stayflow.inventory.infrastructure.config

import com.diid.stayflow.inventory.adapter.outbound.persistence.JdbcServiceAccountReadinessReader
import com.diid.stayflow.inventory.application.port.inbound.ReadServiceAccountReadinessUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.port.outbound.ServiceAccountReadinessReader
import com.diid.stayflow.inventory.application.service.InventoryAccess
import com.diid.stayflow.inventory.application.service.ReadServiceAccountReadinessService
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
class ServiceAccountReadinessConfiguration {
    @Bean fun serviceAccountReadinessReader(jdbc: JdbcTemplate): ServiceAccountReadinessReader = JdbcServiceAccountReadinessReader(jdbc)

    @Bean fun readServiceAccountReadiness(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        reader: ServiceAccountReadinessReader,
    ): ReadServiceAccountReadinessUseCase = ReadServiceAccountReadinessService(work, access, reader)
}
