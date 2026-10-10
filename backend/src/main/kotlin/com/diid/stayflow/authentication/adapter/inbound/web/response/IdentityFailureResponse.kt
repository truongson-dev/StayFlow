package com.diid.stayflow.authentication.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude

@JsonInclude(JsonInclude.Include.NON_NULL)
data class IdentityFailureResponse(
    val code: String,
    val message: String = code,
    val params: Map<String, Any>? = null,
)
