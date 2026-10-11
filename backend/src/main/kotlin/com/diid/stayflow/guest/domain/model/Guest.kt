package com.diid.stayflow.guest.domain.model

import java.time.Instant

enum class GuestSource {
    DIRECT,
    WALKIN,
    ZALO,
    FB,
    AGODA,
    BOOKING_COM,
    WEBSITE,
    OTA_OTHER,
}

/** Long-lived contact profile; identity documents never live here. */
data class GuestProfile(
    val fullName: String,
    val phone: String?,
    val email: String?,
    val nationality: String?,
    val source: GuestSource,
    val tags: List<String>,
    val note: String?,
)

data class Guest(
    val id: String,
    val accommodationId: String,
    val code: String,
    val profile: GuestProfile,
    val isActive: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** The profile's personal data was deleted under retention (or on request with no open booking). */
    val erased: Boolean = false,
    /** The contact was overwritten with [GuestErasure] placeholders at the guest's request while a booking was open. */
    val anonymised: Boolean = false,
)

data class GuestSearch(
    val text: String?,
    val tag: String?,
    val source: GuestSource?,
    val page: Int,
    val size: Int,
)

data class GuestPage(
    val items: List<Guest>,
    val hasNext: Boolean,
)

/** Identifying profile fields, persisted only in guest_sensitive. */
data class GuestContact(
    val fullName: String,
    val phone: String?,
    val email: String?,
    val note: String?,
)
