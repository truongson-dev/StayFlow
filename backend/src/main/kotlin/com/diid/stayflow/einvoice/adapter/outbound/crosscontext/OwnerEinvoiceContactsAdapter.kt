package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadOwnerContactsUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceOwnerContact
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceOwners
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase

class OwnerEinvoiceContactsAdapter(
    private val accommodations: ReadAccommodationContextUseCase,
    private val owners: ReadOwnerContactsUseCase,
) : EinvoiceOwners {
    override fun contact(accommodationId: String): EinvoiceOwnerContact? {
        val hotel = accommodations.execute(accommodationId) ?: return null
        return owners.execute(setOf(hotel.ownerId))[hotel.ownerId]?.let { EinvoiceOwnerContact(it.name, it.email, hotel.name) }
    }
}
