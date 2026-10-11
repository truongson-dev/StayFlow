package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.inventory.application.command.InventoryActor
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuthorization
import com.diid.stayflow.inventory.application.result.InventoryOperationException
import com.diid.stayflow.inventory.application.result.InventoryOperationFailureKind

/** Authorization owns scope: owner of the accommodation, or available staff of it holding the permission. */
class AuthorizationInventoryAdapter(
    private val authorize: AuthorizeActionUseCase,
) : InventoryAuthorization {
    override fun require(
        actor: InventoryActor,
        accommodationId: String,
        permission: String,
    ) {
        val decision =
            inventoryContext {
                authorize.execute(
                    AuthorizeActionQuery(
                        AuthorizationActorContext(actor.type, actor.id, actor.accommodationId),
                        permission,
                        accommodationId,
                    ),
                )
            }
        if (decision.allowed) return
        val kind =
            when (decision.failureKind) {
                "UNAUTHENTICATED" -> InventoryOperationFailureKind.UNAUTHENTICATED
                "NOT_FOUND" -> InventoryOperationFailureKind.NOT_FOUND
                "INVALID_INPUT" -> InventoryOperationFailureKind.INVALID_INPUT
                else -> InventoryOperationFailureKind.FORBIDDEN
            }
        throw InventoryOperationException(
            decision.actionRequirementCode ?: "INVENTORY_${kind.name}",
            kind,
            "Operation is not permitted",
            decision.actionRequirementParams,
        )
    }
}
