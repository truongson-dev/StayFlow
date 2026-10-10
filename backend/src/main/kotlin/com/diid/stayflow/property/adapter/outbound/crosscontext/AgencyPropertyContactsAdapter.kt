package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.inbound.ReadAgencyContactsUseCase
import com.diid.stayflow.agency.application.query.ReadAgencyContactsQuery
import com.diid.stayflow.property.application.port.outbound.PropertyAgencyContacts
import com.diid.stayflow.property.application.port.outbound.PropertyMailContact

class AgencyPropertyContactsAdapter(
    private val agencies: ReadAgencyContactsUseCase,
) : PropertyAgencyContacts {
    override fun of(agencyId: String) =
        agencies.execute(ReadAgencyContactsQuery(setOf(agencyId))).firstOrNull()?.let { PropertyMailContact(it.name, it.email) }
}
