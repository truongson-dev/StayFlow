package com.diid.stayflow.support.adapter.inbound.web.request

import jakarta.validation.constraints.NotBlank

data class OpenSupportTicketRequest(
    @field:NotBlank val category: String,
    @field:NotBlank val content: String,
)

data class ReplySupportTicketRequest(
    @field:NotBlank val content: String,
    val internal: Boolean = false,
)

data class SupportTicketStatusRequest(
    @field:NotBlank val status: String,
)

data class TransferSupportTicketRequest(
    @field:NotBlank val handlingParty: String,
)
