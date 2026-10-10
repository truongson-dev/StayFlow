package com.diid.stayflow.configuration.adapter.inbound.web.mapper

import com.diid.stayflow.configuration.adapter.inbound.web.response.AppUpdatePolicyResponse
import com.diid.stayflow.configuration.application.result.AppUpdatePolicyResult

fun AppUpdatePolicyResult.toAppUpdateResponse() =
    AppUpdatePolicyResponse(
        platform,
        version,
        build,
        notes,
        storeUrl,
        published,
        revision,
        updatedAt,
    )
