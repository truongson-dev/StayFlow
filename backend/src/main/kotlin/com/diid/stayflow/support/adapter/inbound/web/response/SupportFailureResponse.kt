package com.diid.stayflow.support.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude

@JsonInclude(JsonInclude.Include.NON_NULL)
data class SupportFailureResponse(
    val code: String,
    val message: String,
    val params: Map<String, Any>? = null,
)
