package com.diid.stayflow.guest.application.query

data class ListGuestsQuery(
    val accommodationId: String,
    val q: String? = null,
    val tag: String? = null,
    val source: String? = null,
    val page: Int = 0,
    val size: Int = 20,
)

data class GuestQuery(
    val accommodationId: String,
    val guestId: String,
)

data class GuestIdentityQuery(
    val accommodationId: String,
    val identityId: String,
)

data class CheckinGroupCodeQuery(
    val accommodationId: String,
    val code: String,
)

data class RecognizeGuestQuery(
    val accommodationId: String,
    val documentType: String,
    val documentNumber: String,
)

data class CheckinLinkQuery(
    val accommodationId: String,
)
