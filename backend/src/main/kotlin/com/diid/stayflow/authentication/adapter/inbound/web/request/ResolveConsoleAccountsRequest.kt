package com.diid.stayflow.authentication.adapter.inbound.web.request

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size

class ResolveConsoleAccountsRequest(
    @field:NotBlank @field:Size(max = 254) val email: String,
    @field:Size(min = 1, max = 128) val password: String,
) {
    override fun toString() = "ResolveConsoleAccountsRequest(credentials=redacted)"
}
