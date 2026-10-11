package com.diid.stayflow.support.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadOwnerContactsUseCase
import com.diid.stayflow.support.application.port.outbound.SupportMailRecipient
import com.diid.stayflow.support.application.port.outbound.SupportOwners

class AuthenticationSupportOwnersAdapter(
    private val owners: ReadOwnerContactsUseCase,
) : SupportOwners {
    override fun contact(ownerId: String) = owners.execute(setOf(ownerId))[ownerId]?.let { SupportMailRecipient(it.name, it.email) }
}
