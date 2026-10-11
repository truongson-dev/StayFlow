package com.diid.stayflow.agency.adapter.outbound.crosscontext

import com.diid.stayflow.agency.application.port.outbound.AgencyClientContext
import com.diid.stayflow.agency.application.port.outbound.ReadAgencyClientContext
import com.diid.stayflow.agency.domain.model.AgencyClientKind
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.support.application.port.inbound.ReadTrialAgencyContextUseCase

class AgencyClientContextAdapter(
    private val properties: ReadAccommodationContextUseCase,
    private val trials: ReadTrialAgencyContextUseCase,
) : ReadAgencyClientContext {
    override fun read(
        kind: AgencyClientKind,
        id: String,
        lock: Boolean,
    ): AgencyClientContext? =
        when (kind) {
            AgencyClientKind.ACCOMMODATION -> properties.execute(id, lock)?.let { AgencyClientContext(it.agencyId, it.deletedAt == null) }
            AgencyClientKind.TRIAL_REQUEST -> trials.execute(id, lock)?.let { AgencyClientContext(it.agencyId, it.assignable) }
        }
}
