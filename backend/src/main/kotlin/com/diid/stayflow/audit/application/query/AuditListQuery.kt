package com.diid.stayflow.audit.application.query

import java.time.Instant

data class AuditListQuery(
    val accommodationId: String,
    val from: Instant,
    val to: Instant,
    val actions: List<String> = emptyList(),
    val actorType: String? = null,
    val actorId: String? = null,
    val entityType: String? = null,
    val entityId: String? = null,
    val search: String? = null,
    val beforeTime: Instant? = null,
    val beforeId: String? = null,
    val size: Int = 50,
    val searchActions: List<String> = emptyList(),
)
