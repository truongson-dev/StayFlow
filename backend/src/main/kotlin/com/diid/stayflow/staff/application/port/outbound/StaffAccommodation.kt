package com.diid.stayflow.staff.application.port.outbound

data class StaffAccommodationContext(
    val id: String,
    val ownerId: String,
    val name: String,
    val available: Boolean,
)

fun interface StaffAccommodation {
    fun read(scope: String): StaffAccommodationContext?
}
