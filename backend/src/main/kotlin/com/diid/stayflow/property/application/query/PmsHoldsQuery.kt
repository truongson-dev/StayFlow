package com.diid.stayflow.property.application.query

import com.diid.stayflow.property.domain.model.PropertyActor

data class PmsHoldsQuery(
    val actor: PropertyActor,
    val accommodationId: String,
)
