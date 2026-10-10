package com.diid.stayflow.property.adapter.inbound.web.request
import jakarta.validation.constraints.NotBlank

data class AccommodationRequest(
    @field:NotBlank val name: String,
    @field:NotBlank val code: String,
    @field:NotBlank val type: String,
    val address: String? = null,
    val hotline: String? = null,
    val email: String? = null,
    /** IANA region id; omitted keeps the stored zone on update and uses Asia/Ho_Chi_Minh on create. */
    val timeZone: String? = null,
)
