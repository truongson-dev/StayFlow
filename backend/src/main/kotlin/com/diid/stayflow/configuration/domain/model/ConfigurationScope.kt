package com.diid.stayflow.configuration.domain.model

import java.time.Instant

data class ConfigurationScope(
    val id: String,
    val ownerId: String,
    val status: String,
    val deletedAt: Instant?,
)
