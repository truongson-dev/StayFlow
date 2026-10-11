package com.diid.stayflow.support.application.query

/** A null [accommodationId] addresses an Agency ticket, which belongs to no hotel. */
data class ReadSupportTicketQuery(
    val accommodationId: String?,
    val ticketId: String,
)

data class ListSupportTicketsQuery(
    val accommodationId: String,
    val page: Int = 0,
    val size: Int = 20,
)

/** A null [accommodationId] addresses an Agency ticket, which belongs to no hotel. */
data class ListSupportMessagesQuery(
    val accommodationId: String?,
    val ticketId: String,
    val page: Int = 0,
    val size: Int = 20,
    val internal: Boolean = false,
)

data class ListAgencyTicketsQuery(
    val page: Int = 0,
    val size: Int = 20,
)
