package com.diid.stayflow.booking.infrastructure.config

import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcStayForBillingReader
import com.diid.stayflow.booking.application.port.inbound.ReadStayForBillingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStaysForBillingUseCase
import com.diid.stayflow.booking.application.port.outbound.StayForBillingReader
import com.diid.stayflow.booking.application.port.outbound.StaysForBillingReader
import com.diid.stayflow.booking.application.service.ReadStayForBillingService
import com.diid.stayflow.booking.application.service.ReadStaysForBillingService
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
class StayBillingConfiguration {
    @Bean fun readStaysForBilling(stays: StaysForBillingReader): ReadStaysForBillingUseCase = ReadStaysForBillingService(stays)

    @Bean fun stayForBillingReader(jdbc: JdbcTemplate): JdbcStayForBillingReader = JdbcStayForBillingReader(jdbc)

    @Bean fun readStayForBilling(stays: StayForBillingReader): ReadStayForBillingUseCase = ReadStayForBillingService(stays)
}
