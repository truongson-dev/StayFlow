package com.diid.stayflow.agency.adapter.inbound.web.request

import jakarta.validation.constraints.Pattern

data class ChangeAgencyRoleRequest(
    @field:Pattern(regexp = "ADMINISTRATOR|CONSULTANT|CUSTOMER_CARE") val role: String,
    @field:Pattern(regexp = "ADMINISTRATOR|CONSULTANT|CUSTOMER_CARE") val expectedRole: String,
)
