package com.diid.stayflow.staff.infrastructure.config

import com.diid.stayflow.staff.adapter.outbound.persistence.JpaStaffActivityRepository
import com.diid.stayflow.staff.adapter.outbound.persistence.JpaStaffProfileRepository
import com.diid.stayflow.staff.adapter.outbound.persistence.JpaWorkShiftRepository
import com.diid.stayflow.staff.adapter.outbound.persistence.mapper.StaffActivityPersistenceMapper
import com.diid.stayflow.staff.adapter.outbound.persistence.mapper.StaffProfilePersistenceMapper
import com.diid.stayflow.staff.adapter.outbound.persistence.mapper.WorkShiftPersistenceMapper
import com.diid.stayflow.staff.domain.port.outbound.StaffActivityRepository
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository
import jakarta.persistence.EntityManager
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class StaffPersistenceConfiguration {
    @Bean fun staffProfiles(em: EntityManager): StaffProfileRepository = JpaStaffProfileRepository(em, StaffProfilePersistenceMapper())

    @Bean fun staffWorkShifts(em: EntityManager): WorkShiftRepository = JpaWorkShiftRepository(em, WorkShiftPersistenceMapper())

    @Bean fun staffActivities(em: EntityManager): StaffActivityRepository = JpaStaffActivityRepository(em, StaffActivityPersistenceMapper())
}
