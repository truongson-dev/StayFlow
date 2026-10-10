package com.diid.stayflow.agency.adapter.outbound.crosscontext
import com.diid.stayflow.agency.application.port.outbound.AgencyClients
import com.diid.stayflow.agency.domain.exception.AgencyFailure
import com.diid.stayflow.agency.domain.exception.AgencyFailureKind
import com.diid.stayflow.property.application.command.TransferAgencyClientsCommand
import com.diid.stayflow.property.application.port.inbound.CountAgencyClientsUseCase
import com.diid.stayflow.property.application.port.inbound.TransferAgencyClientsUseCase
import com.diid.stayflow.property.application.result.PropertyContextException

class PropertyAgencyClientsAdapter(
    private val count: CountAgencyClientsUseCase,
    private val transfer: TransferAgencyClientsUseCase,
) : AgencyClients {
    override fun count(agencyId: String) = count.execute(agencyId)

    override fun transfer(
        sourceId: String,
        targetId: String,
    ) = try {
        transfer.execute(TransferAgencyClientsCommand(sourceId, targetId))
    } catch (failure: PropertyContextException) {
        throw AgencyFailure(
            failure.code,
            AgencyFailureKind.entries.find { it.name == failure.kind } ?: AgencyFailureKind.CONFLICT,
            failure.message,
        )
    }
}
