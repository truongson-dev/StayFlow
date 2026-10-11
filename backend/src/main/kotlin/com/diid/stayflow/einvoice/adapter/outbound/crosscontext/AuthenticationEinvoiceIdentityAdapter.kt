package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.einvoice.application.command.EinvoiceActor
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceIdentity
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationException
import com.diid.stayflow.einvoice.application.result.EinvoiceOperationFailureKind

class AuthenticationEinvoiceIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : EinvoiceIdentity {
    override fun current(): EinvoiceActor {
        val actor =
            einvoiceContext { identities.execute() }
                ?: throw EinvoiceOperationException(
                    "EINVOICE_UNAUTHENTICATED",
                    EinvoiceOperationFailureKind.UNAUTHENTICATED,
                    "Authentication is required",
                )
        return EinvoiceActor(actor.type, actor.id, actor.accommodationId)
    }
}
