package com.diid.stayflow.dataimport.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.dataimport.application.port.outbound.ImportActor
import com.diid.stayflow.dataimport.application.port.outbound.ImportIdentity
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.exception.DataImportFailureKind

class AuthenticationImportIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : ImportIdentity {
    override fun current(): ImportActor {
        val actor =
            dataImportContext { identities.execute() }
                ?: throw DataImportFailure(
                    "DATA_IMPORT_UNAUTHENTICATED",
                    DataImportFailureKind.UNAUTHENTICATED,
                    "Authentication is required",
                )
        return ImportActor(actor.type, actor.id, actor.accommodationId)
    }
}
