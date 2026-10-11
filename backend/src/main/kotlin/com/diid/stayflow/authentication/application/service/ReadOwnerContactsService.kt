package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.inbound.ReadOwnerContactsUseCase
import com.diid.stayflow.authentication.application.result.OwnerContactResult
import com.diid.stayflow.authentication.domain.port.outbound.OwnerContactDirectory

class ReadOwnerContactsService(
    private val owners: OwnerContactDirectory,
    private val work: AuthenticationTransaction,
) : ReadOwnerContactsUseCase {
    override fun execute(ownerIds: Set<String>): Map<String, OwnerContactResult> =
        if (ownerIds.isEmpty()) {
            emptyMap()
        } else {
            work.execute {
                owners.contacts(ownerIds).associate { it.id to OwnerContactResult(it.id, it.name, it.email, it.phone, it.active) }
            }
        }
}
