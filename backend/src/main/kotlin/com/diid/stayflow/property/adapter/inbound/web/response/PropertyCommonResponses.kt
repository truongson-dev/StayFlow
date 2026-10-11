package com.diid.stayflow.property.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude

data class PropertyPageResponse<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class PropertyChallengeResponse(
    val challengeId: String,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class PropertyFailureResponse(
    val code: String,
    val message: String?,
    val params: Map<String, Any>? = null,
)
