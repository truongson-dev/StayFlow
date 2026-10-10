package com.diid.stayflow.support.application.service.mapper

import com.diid.stayflow.support.application.result.TrialRequestResult
import com.diid.stayflow.support.domain.model.TrialRequest

fun TrialRequest.toResult(
    claimedByAgencyName: String? = null,
    contactVisible: Boolean = true,
    cancelReasonVisible: Boolean = contactVisible,
) = TrialRequestResult(
    id,
    code,
    fullName,
    phone.takeIf { contactVisible },
    email.takeIf { contactVisible },
    need,
    note,
    status.name,
    claimedByAgencyId,
    claimedByAgencyName,
    claimedAt,
    cancelReason?.name?.takeIf { cancelReasonVisible },
    cancelNote?.takeIf { cancelReasonVisible },
    createdAt,
    updatedAt,
)
