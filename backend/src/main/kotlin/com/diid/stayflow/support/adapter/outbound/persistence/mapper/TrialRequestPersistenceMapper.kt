package com.diid.stayflow.support.adapter.outbound.persistence.mapper

import com.diid.stayflow.support.adapter.outbound.persistence.entity.TrialRequestJpaEntity
import com.diid.stayflow.support.domain.model.TrialRequest
import com.diid.stayflow.support.domain.model.TrialRequestCancelReason
import com.diid.stayflow.support.domain.model.TrialRequestStatus

class TrialRequestPersistenceMapper {
    fun request(row: TrialRequestJpaEntity) =
        TrialRequest.rehydrate(
            row.id,
            row.code,
            row.fullName,
            row.phone,
            row.email,
            row.need,
            row.note,
            row.language,
            TrialRequestStatus.valueOf(row.status),
            row.claimedByAgencyId,
            row.claimedAt,
            row.cancelReason?.let(TrialRequestCancelReason::valueOf),
            row.cancelNote,
            row.createdAt,
            row.updatedAt,
        )

    fun entity(request: TrialRequest) =
        TrialRequestJpaEntity(
            request.id,
            request.code,
            request.fullName,
            request.phone,
            request.phoneKey,
            request.email,
            request.need,
            request.note,
            request.language,
            request.status.name,
            request.claimedByAgencyId,
            request.claimedAt,
            request.cancelReason?.name,
            request.cancelNote,
            request.createdAt,
            request.updatedAt,
        )
}
