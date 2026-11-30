package com.diid.stayflow.support.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyContactsUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyDirectoryUseCase
import com.diid.stayflow.agency.application.query.ReadAgencyContactsQuery
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.port.outbound.SupportAgencyContact

class AgencySupportAgenciesAdapter(
    private val directory: ReadAgencyDirectoryUseCase,
    private val contacts: ReadAgencyContactsUseCase,
) : SupportAgencies {
    override fun names(ids: Set<String>) = if (ids.isEmpty()) emptyMap() else directory.execute(ids)

    override fun contacts(ids: Set<String>?) =
        if (ids?.isEmpty() == true) {
            emptyList()
        } else {
            contacts.execute(ReadAgencyContactsQuery(ids)).map { SupportAgencyContact(it.id, it.name, it.email, it.phone) }
        }
}
