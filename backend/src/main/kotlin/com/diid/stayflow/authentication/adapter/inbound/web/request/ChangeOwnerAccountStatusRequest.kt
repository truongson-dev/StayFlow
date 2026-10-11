package com.diid.stayflow.authentication.adapter.inbound.web.request

import jakarta.validation.constraints.NotNull

data class ChangeOwnerAccountStatusRequest(
    @field:NotNull val active: Boolean?,
)
