package com.diid.stayflow.dataimport.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.dataimport.application.port.outbound.ImportActor
import com.diid.stayflow.dataimport.application.port.outbound.ImportAuthorization
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.exception.DataImportFailureKind

/** Authorization owns scope: owner of the accommodation, or available staff of it holding the permission. */
class AuthorizationImportAdapter(
    private val authorize: AuthorizeActionUseCase,
) : ImportAuthorization {
    override fun require(
        actor: ImportActor,
        accommodationId: String,
        permission: String,
    ) {
        val decision =
            dataImportContext {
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
                "UNAUTHENTICATED" -> DataImportFailureKind.UNAUTHENTICATED
                "NOT_FOUND" -> DataImportFailureKind.NOT_FOUND
                "INVALID_INPUT" -> DataImportFailureKind.INVALID_INPUT
                else -> DataImportFailureKind.FORBIDDEN
            }
        throw DataImportFailure(
            decision.actionRequirementCode ?: "DATA_IMPORT_${kind.name}",
            kind,
            "Operation is not permitted",
            decision.actionRequirementParams,
        )
    }
}
