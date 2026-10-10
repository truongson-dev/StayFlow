package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.inbound.ReadActiveStaffContextUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.result.ActiveStaffContextResult
import com.diid.stayflow.staff.domain.port.outbound.StaffProfileRepository

class ReadActiveStaffContextService(
    private val work: StaffUnitOfWork,
    private val staff: StaffProfileRepository,
) : ReadActiveStaffContextUseCase {
    override fun execute(accommodationId: String) =
        context {
            work.execute {
                buildList {
                    var offset = 0
                    do {
                        val page = staff.list(accommodationId, null, null, true, offset, 500)
                        addAll(page.map { ActiveStaffContextResult(it.id, it.name) })
                        offset += page.size
                    } while (page.size == 500)
                }
            }
        }
}
