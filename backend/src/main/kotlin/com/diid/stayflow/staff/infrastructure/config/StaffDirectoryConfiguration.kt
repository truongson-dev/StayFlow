package com.diid.stayflow.staff.infrastructure.config

import com.diid.stayflow.staff.adapter.outbound.persistence.JpaOnDutyStaffRepository
import com.diid.stayflow.staff.adapter.outbound.persistence.JpaStaffRosterRepository
import com.diid.stayflow.staff.adapter.outbound.persistence.JpaStaffShiftSpanRepository
import com.diid.stayflow.staff.adapter.outbound.persistence.mapper.StaffProfilePersistenceMapper
import com.diid.stayflow.staff.application.port.inbound.ReadActiveStaffContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadOnDutyStaffContextUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.service.ReadActiveStaffContextService
import com.diid.stayflow.staff.application.service.ReadOnDutyStaffContextService
import com.diid.stayflow.staff.domain.port.outbound.OnDutyStaffRepository
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import com.diid.stayflow.staff.domain.port.outbound.StaffRosterRepository
import com.diid.stayflow.staff.domain.port.outbound.StaffShiftSpanRepository
import jakarta.persistence.EntityManager
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class StaffDirectoryConfiguration {
    @Bean fun readActiveStaffContext(
        work: StaffUnitOfWork,
        staff: StaffProfileRepository,
    ): ReadActiveStaffContextUseCase = ReadActiveStaffContextService(work, staff)

    @Bean fun staffRosterRepository(em: EntityManager): StaffRosterRepository = JpaStaffRosterRepository(em)

    @Bean fun staffShiftSpanRepository(em: EntityManager): StaffShiftSpanRepository = JpaStaffShiftSpanRepository(em)

    @Bean fun onDutyStaffRepository(em: EntityManager): OnDutyStaffRepository =
        JpaOnDutyStaffRepository(
            em,
            StaffProfilePersistenceMapper(),
        )

    @Bean fun readOnDutyStaffContext(
        work: StaffUnitOfWork,
        staff: OnDutyStaffRepository,
    ): ReadOnDutyStaffContextUseCase = ReadOnDutyStaffContextService(work, staff)
}
