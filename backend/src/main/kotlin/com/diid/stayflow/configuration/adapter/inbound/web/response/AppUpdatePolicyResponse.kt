package com.diid.stayflow.configuration.adapter.inbound.web.response

import java.time.Instant

data class AppUpdatePolicyResponse(
    val platform: String,
    val version: String,
    val build: String,
    val notes: String,
    val storeUrl: String?,
    val published: Boolean,
    val revision: Long,
    val updatedAt: Instant,
)

data class PublicAppUpdateResponse(
    val policy: AppUpdatePolicyResponse?,
)
