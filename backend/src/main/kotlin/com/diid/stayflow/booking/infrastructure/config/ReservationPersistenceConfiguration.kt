package com.diid.stayflow.booking.infrastructure.config

import com.diid.stayflow.booking.adapter.outbound.persistence.JpaReservationPmsStayRepository
import com.diid.stayflow.booking.adapter.outbound.persistence.JpaReservationRepository
import com.diid.stayflow.booking.adapter.outbound.persistence.SpringDataReservationRepository
import com.diid.stayflow.booking.adapter.outbound.persistence.mapper.ReservationPersistenceMapper
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import jakarta.persistence.EntityManager
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class ReservationPersistenceConfiguration {
    @Bean fun reservationPmsStayMapper() =
        com.diid.stayflow.booking.adapter.outbound.persistence.mapper
            .ReservationPmsStayPersistenceMapper()

    @Bean fun reservationPmsStays(
        entities: EntityManager,
        mapper: com.diid.stayflow.booking.adapter.outbound.persistence.mapper.ReservationPmsStayPersistenceMapper,
    ): com.diid.stayflow.booking.domain.port.outbound.ReservationPmsStayRepository = JpaReservationPmsStayRepository(entities, mapper)

    @Bean fun reservationPersistenceMapper() = ReservationPersistenceMapper()

    @Bean fun reservationRepository(
        rows: SpringDataReservationRepository,
        mapper: ReservationPersistenceMapper,
        entities: EntityManager,
        clock: Clock,
    ): ReservationRepository = JpaReservationRepository(rows, mapper, entities, clock)
}
