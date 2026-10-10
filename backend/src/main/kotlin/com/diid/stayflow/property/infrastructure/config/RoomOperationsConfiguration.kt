package com.diid.stayflow.property.infrastructure.config

import com.diid.stayflow.property.adapter.outbound.persistence.JdbcRoomStatusHistory
import com.diid.stayflow.property.application.port.inbound.ChangeRoomOperationalStatusUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyAudit
import com.diid.stayflow.property.application.port.outbound.PropertyCleaningTasks
import com.diid.stayflow.property.application.port.outbound.PropertyReservations
import com.diid.stayflow.property.application.port.outbound.PropertyRoomStatusHistory
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.service.ChangeRoomOperationalStatusService
import com.diid.stayflow.property.application.service.PropertyAccess
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class RoomOperationsConfiguration {
    @Bean fun roomStatusHistory(jdbc: JdbcTemplate): PropertyRoomStatusHistory = JdbcRoomStatusHistory(jdbc)

    @Bean fun changeRoomOperationalStatus(
        work: PropertyUnitOfWork,
        access: PropertyAccess,
        reservations: PropertyReservations,
        rooms: RoomRepository,
        statuses: RoomStatusRepository,
        cleaning: PropertyCleaningTasks,
        history: PropertyRoomStatusHistory,
        audit: PropertyAudit,
        clock: Clock,
    ): ChangeRoomOperationalStatusUseCase =
        ChangeRoomOperationalStatusService(work, access, reservations, rooms, statuses, cleaning, history, clock, audit)
}
