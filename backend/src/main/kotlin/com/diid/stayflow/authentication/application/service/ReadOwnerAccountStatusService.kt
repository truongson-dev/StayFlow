package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.inbound.ReadOwnerAccountStatusUseCase
import com.diid.stayflow.authentication.application.result.OwnerAccountStatusResult

class ReadOwnerAccountStatusService(
    private val access: OwnerAccountAdministration,
    private val transaction: AuthenticationTransaction,
) : ReadOwnerAccountStatusUseCase {
    override fun execute(ownerId: String): OwnerAccountStatusResult =
        transaction.execute {
            access.requireAdmin()
            val owner = access.owner(ownerId)
            OwnerAccountStatusResult(owner.subject.id, owner.active)
        }
}
