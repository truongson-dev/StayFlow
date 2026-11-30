package com.diid.stayflow.configuration.application.result

import java.time.Instant

data class AppUpdatePolicyResult(
    val platform: String,
    val version: String,
    val build: String,
    val notes: String,
    val storeUrl: String?,
    val published: Boolean,
    val revision: Long,
    val updatedAt: Instant,
)
