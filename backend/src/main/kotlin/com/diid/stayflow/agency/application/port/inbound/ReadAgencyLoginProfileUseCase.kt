package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.query.ReadAgencyIdentityContextQuery
import com.diid.stayflow.agency.application.result.AgencyLoginProfileResult

/** Internal Authentication contract: who the Agency account is and whether it may sign in. */
interface ReadAgencyLoginProfileUseCase {
    fun execute(query: ReadAgencyIdentityContextQuery): AgencyLoginProfileResult?
}
