package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.inbound.ListAgenciesUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.service.mapper.toResult
import com.diid.stayflow.agency.domain.exception.invalid
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository

class ListAgenciesService(
    private val work: AgencyUnitOfWork,
    private val access: AgencyAccess,
    private val accounts: AgencyWorkspaceRepository,
) : ListAgenciesUseCase {
    override fun execute(
        page: Int,
        size: Int,
    ) = work.execute {
        access.manage()
        if (page < 0 || size !in 1..100 || page.toLong() * size > Int.MAX_VALUE) invalid("Invalid pagination")
        val rows = accounts.listOrganizations(page * size, size + 1)
        com.diid.stayflow.agency.application.result
            .AgencyPage(rows.take(size).map { it.toResult() }, page, size, rows.size > size)
    }
}
