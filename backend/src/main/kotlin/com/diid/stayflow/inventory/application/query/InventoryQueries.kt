package com.diid.stayflow.inventory.application.query

import java.time.LocalDate

/** One record of the accommodation by id. */
data class InventoryRecordQuery(
    val accommodationId: String,
    val id: String,
)

data class ListSuppliersQuery(
    val accommodationId: String,
    val q: String?,
    val active: Boolean?,
    val page: Int,
    val size: Int,
)

data class ListItemsQuery(
    val accommodationId: String,
    val q: String?,
    val type: String?,
    val group: String?,
    val low: Boolean?,
    val page: Int,
    val size: Int,
)

data class ListInternalItemsQuery(
    val accommodationId: String,
    val q: String?,
    val group: String?,
    val low: Boolean?,
    val page: Int,
    val size: Int,
)

data class ListDocumentsQuery(
    val accommodationId: String,
    val type: String?,
    val store: String?,
    val status: String?,
    val page: Int,
    val size: Int,
)

data class ListMovementsQuery(
    val accommodationId: String,
    val store: String?,
    val itemId: String?,
    val documentId: String?,
    val page: Int,
    val size: Int,
)

data class ListServiceOrdersQuery(
    val accommodationId: String,
    val status: String?,
    val bookingId: String?,
    val page: Int,
    val size: Int,
    val reservationId: String? = null,
)

/** Active FRONT items a guest can order, optionally by search text and group. */
data class GuestItemsQuery(
    val accommodationId: String,
    val q: String?,
    val group: String?,
    val page: Int,
    val size: Int,
)

/** Guest order cash still with housekeepers; optional [bookingId] and [reservationId] filters intersect. */
data class PendingGuestCashQuery(
    val accommodationId: String,
    val bookingId: String? = null,
    val reservationId: String? = null,
)

/**
 * The orders of one booking still open (not served nor cancelled); [reservationId] narrows them to the guest orders of
 * one stay (B81: the check-out of one room).
 */
data class OpenBookingOrdersQuery(
    val accommodationId: String,
    val bookingId: String?,
    val reservationId: String? = null,
)

/** The orders the current guest placed from their own stay, newest first. */
data class GuestOrdersQuery(
    val accommodationId: String,
    val page: Int,
    val size: Int,
)

/** Business dates in the accommodation time zone, `from ≤ to`, at most 366 days. */
data class InventoryFactsQuery(
    val accommodationId: String,
    val from: LocalDate,
    val to: LocalDate,
)
