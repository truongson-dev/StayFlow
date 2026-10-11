package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.inventory.application.command.InventoryActor
import com.diid.stayflow.inventory.application.port.outbound.InventoryIdentity
import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.inventory.application.result.InventoryOperationFailureKind

class AuthenticationInventoryIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : InventoryIdentity {
    override fun current(): InventoryActor {
        val actor =
            inventoryContext { identities.execute() }
                ?: throw InventoryOperationException(
                    "INVENTORY_UNAUTHENTICATED",
                    InventoryOperationFailureKind.UNAUTHENTICATED,
                    "Authentication is required",
                )
        return InventoryActor(actor.type, actor.id, actor.accommodationId)
    }
}
