package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.inbound.ReadMonitoringStaffUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffRoleDirectory
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.result.MonitoringStaffResult
import com.diid.stayflow.staff.domain.port.outbound.StaffRosterRepository
import java.time.Instant

class ReadMonitoringStaffService(
    private val work: StaffUnitOfWork,
    private val roster: StaffRosterRepository,
    private val roles: StaffRoleDirectory,
) : ReadMonitoringStaffUseCase {
    override fun read(
        accommodationId: String,
        at: Instant,
    ): List<MonitoringStaffResult> =
        work.execute {
            val people = roster.find(accommodationId, at)
            val codes = if (people.isEmpty()) emptyMap() else roles.read(accommodationId, people.map { it.id }.toSet())
            people.map {
                MonitoringStaffResult(
                    it.id,
                    it.name,
                    it.onDuty,
                    it.shiftStartedAt,
                    it.shiftEndsAt,
                    codes[it.id].orEmpty().sorted(),
                )
            }
        }
}
