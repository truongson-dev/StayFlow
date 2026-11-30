package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.query.ReadAgencyIdentityContextQuery
import com.diid.stayflow.agency.application.result.AgencyIdentityContextResult

interface ReadAgencyIdentityContextUseCase {
    fun execute(query: ReadAgencyIdentityContextQuery): AgencyIdentityContextResult?
}
