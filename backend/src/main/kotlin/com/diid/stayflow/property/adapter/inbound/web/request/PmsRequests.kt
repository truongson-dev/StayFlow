package com.diid.stayflow.property.adapter.inbound.web.request

import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size

/** The hotel's name is set in StayFlow; a PMS sync sends it only to change it, and an absent name keeps it. */
data class PmsHotelRequest(
    val name: String? = null,
    val code: String? = null,
    val type: String? = null,
    val address: String? = null,
    val hotline: String? = null,
    val email: String? = null,
)

data class PmsRoomTypeRequest(
    val code: String? = null,
    @field:NotBlank val name: String,
    val standardAdult: Int,
    val standardChildren: Int,
    val maxAdult: Int,
    val maxChildren: Int,
)

data class PmsRoomTypesRequest(
    @field:Valid @field:Size(max = 5000) val items: List<PmsRoomTypeRequest>,
)

/** `status` is the state of a NEW room only; a catalog import never changes an existing room's status. */
data class PmsRoomRequest(
    val code: String? = null,
    @field:NotBlank val name: String,
    @field:NotBlank val type: String,
    val floor: String? = null,
    val status: String? = null,
)

/** `currency` is what the PMS showed its prices in (VND, OTHER or UNKNOWN); absent means UNKNOWN. */
data class PmsRoomsRequest(
    @field:Valid @field:Size(max = 5000) val items: List<PmsRoomRequest>,
    val currency: String? = null,
)

data class PmsStayRequest(
    @field:NotBlank val accountId: String,
    @field:NotBlank val bookingId: String,
    @field:NotBlank val roomStayId: String,
)

data class PmsRoomStatusRequest(
    @field:NotBlank val roomName: String,
    @field:NotBlank val status: String,
    @field:Valid val stay: PmsStayRequest? = null,
)

data class PmsRoomStatusesRequest(
    @field:Valid @field:Size(max = 5000) val items: List<PmsRoomStatusRequest>,
)
