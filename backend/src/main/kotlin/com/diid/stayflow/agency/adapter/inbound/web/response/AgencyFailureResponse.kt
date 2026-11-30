package com.diid.stayflow.agency.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude

@JsonInclude(JsonInclude.Include.NON_NULL)
data class AgencyFailureResponse(
    val code: String,
    val message: String,
    val params: Map<String, Any>? = null,
)
