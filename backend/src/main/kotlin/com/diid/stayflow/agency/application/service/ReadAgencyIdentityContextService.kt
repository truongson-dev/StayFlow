package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyIdentityContextUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.query.ReadAgencyIdentityContextQuery
import com.diid.stayflow.agency.application.result.AgencyIdentityContextResult
import com.diid.stayflow.agency.domain.exception.invalid
import com.diid.stayflow.agency.domain.model.AgencyAccount
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository

/** Internal identity lookup; does not invoke Authentication or expose credentials. */
class ReadAgencyIdentityContextService(
    private val accounts: AgencyAccountRepository,
    private val work: AgencyUnitOfWork,
) : ReadAgencyIdentityContextUseCase {
    override fun execute(query: ReadAgencyIdentityContextQuery): AgencyIdentityContextResult? =
        work.execute {
            if ((query.id == null) == (query.email == null)) invalid("Provide exactly one agency identity selector")
            val account =
                if (query.id != null) {
                    accounts.find(query.id, query.lock)
                } else {
                    val candidate = accounts.findByEmail(AgencyAccount.normalizeEmail(requireNotNull(query.email)))
                    if (query.lock && candidate != null) accounts.find(candidate.id, true) else candidate
                }
            account?.let { AgencyIdentityContextResult(it.id, it.email, it.active, it.name, it.phone) }
        }
}
