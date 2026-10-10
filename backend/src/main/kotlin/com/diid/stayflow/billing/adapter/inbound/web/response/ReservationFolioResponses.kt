package com.diid.stayflow.billing.adapter.inbound.web.response

data class FolioCoverResponse(
    val reservationId: String,
    val kinds: List<String>,
)

data class FolioAccountResponse(
    val folio: FolioResponse,
    val rooms: List<FolioCoverResponse>,
)

data class BookingFoliosResponse(
    val mode: String,
    val folios: List<FolioAccountResponse>,
)

data class ReceivablePartyResponse(
    val name: String,
    val contactName: String?,
    val contactPhone: String?,
    val contactEmail: String?,
    val remaining: Long?,
)

data class ReceivablePartiesResponse(
    val parties: List<ReceivablePartyResponse>,
)
