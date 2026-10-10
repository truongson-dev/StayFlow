package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.reporting.application.port.outbound.ReportingActor
import com.diid.stayflow.reporting.application.port.outbound.ReportingIdentity
import com.diid.stayflow.reporting.application.result.ReportingOperationException
import com.diid.stayflow.reporting.application.result.ReportingOperationFailureKind

class AuthenticationReportingIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : ReportingIdentity {
    override fun current(): ReportingActor {
        val actor =
            reportingContext { identities.execute() }
                ?: throw ReportingOperationException(
                    "REPORTING_UNAUTHENTICATED",
                    ReportingOperationFailureKind.UNAUTHENTICATED,
                    "Authentication is required",
                )
        return ReportingActor(actor.type, actor.id, actor.accommodationId)
    }
}
