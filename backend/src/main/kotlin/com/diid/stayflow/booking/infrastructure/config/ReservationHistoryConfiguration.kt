package com.diid.stayflow.booking.infrastructure.config

import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcReservationHistoryReader
import com.diid.stayflow.booking.application.port.inbound.ReadReservationHistoryCoverageUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationHistoryReader
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.ReadReservationHistoryCoverageService
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
class ReservationHistoryConfiguration {
    @Bean fun readReservationHistoryCoverage(
        work: BookingUnitOfWork,
        access: BookingAccess,
        history: ReservationHistoryReader,
    ): ReadReservationHistoryCoverageUseCase = ReadReservationHistoryCoverageService(work, access, history)

    @Bean fun reservationHistoryReader(jdbc: JdbcTemplate): ReservationHistoryReader = JdbcReservationHistoryReader(jdbc)
}
