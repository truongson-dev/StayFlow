package com.diid.stayflow.guest.application.result

/**
 * What one declared guest of a stay shares in the common data, never the sensitive data: exactly one of [bookingId] and
 * [reservationId] names the stay (the booking, or the reservation of a desk stay without one). [ageGroup] is `ADULT` or
 * `CHILD`, [gender] `female`, `male` or `other`, [nationality] an ISO 3166-1 alpha-2 code; each but [ageGroup] may be unknown.
 */
data class StayGuestFactResult(
    val bookingId: String?,
    val reservationId: String?,
    val ageGroup: String,
    val gender: String?,
    val birthYear: Int?,
    val nationality: String?,
)
