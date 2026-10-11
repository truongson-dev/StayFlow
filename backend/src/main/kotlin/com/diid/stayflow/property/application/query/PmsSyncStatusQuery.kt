package com.diid.stayflow.property.application.query

import com.diid.stayflow.property.domain.model.PropertyActor

data class PmsSyncStatusQuery(
    val actor: PropertyActor,
    val accommodationId: String,
)
