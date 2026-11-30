package com.diid.stayflow.support.application.command

data class OpenSupportTicketCommand(
    val accommodationId: String,
    val category: String,
    val content: String,
)

/** A null [accommodationId] addresses an Agency ticket, which belongs to no hotel. */
data class ReplySupportTicketCommand(
    val accommodationId: String?,
    val ticketId: String,
    val content: String,
    val internal: Boolean = false,
)

/** A null [accommodationId] addresses an Agency ticket, which belongs to no hotel. */
data class ChangeSupportTicketStatusCommand(
    val accommodationId: String?,
    val ticketId: String,
    val status: String,
)

data class OpenAgencyTicketCommand(
    val category: String,
    val content: String,
)

data class TransferSupportTicketCommand(
    val accommodationId: String,
    val ticketId: String,
    val handlingParty: String,
)
