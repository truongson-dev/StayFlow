package com.diid.stayflow.agency.domain.port.outbound

import com.diid.stayflow.agency.domain.model.AgencyAccount

interface AgencyAccountRepository {
    fun create(account: AgencyAccount): AgencyAccount

    fun find(
        id: String,
        lock: Boolean = false,
    ): AgencyAccount?

    fun findByEmail(email: String): AgencyAccount?

    fun save(account: AgencyAccount): AgencyAccount
}
