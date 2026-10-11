package com.diid.stayflow.support.adapter.inbound.web.mapper

import com.diid.stayflow.support.adapter.inbound.web.response.TrialRequestPageResponse
import com.diid.stayflow.support.adapter.inbound.web.response.TrialRequestResponse
import com.diid.stayflow.support.adapter.inbound.web.response.TrialRequestSubmittedResponse
import com.diid.stayflow.support.application.result.TrialRequestPage
import com.diid.stayflow.support.application.result.TrialRequestResult

class TrialRequestWebMapper {
    fun request(r: TrialRequestResult) =
        TrialRequestResponse(
            r.id,
            r.code,
            r.fullName,
            r.phone,
            r.email,
            r.need,
            r.note,
            r.status,
            r.claimedByAgencyId,
            r.claimedByAgencyName,
            r.claimedAt,
            r.cancelReason,
            r.cancelNote,
            r.createdAt,
            r.updatedAt,
            r.canHandle,
        )

    fun submitted(r: TrialRequestResult) = TrialRequestSubmittedResponse(r.id, r.code, r.status, r.createdAt)

    fun requests(r: TrialRequestPage) = TrialRequestPageResponse(r.items.map(::request), r.page, r.size, r.hasNext, r.total, r.statusCounts)
}
