package com.diid.stayflow.booking.application.command

/** Only allocations confirmed by reception cross the HTTP boundary; empty drafts do not reserve rooms. */
data class WalkInAllocation(
    val roomId: String?,
    val identityIds: List<String?>?,
)

/**
 * [applyEarlySurcharge] answers `BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED` for every room's surcharge at once.
 * [bookerIdentityId] names the declared person the walk-in booker is, so that person's stay uses the booker's profile
 * and the person is one guest profile; none when the booker is not one of the guests received. [processCaseId] is the
 * check-in case the desk opened for this arrival before the booking existed; every room of the walk-in checks in in
 * one pass, so the process hears of all of them together and binds that one case to the booking.
 */
data class ReceiveWalkInCommand(
    val booking: CreateWalkInBookingCommand,
    val groupCode: String?,
    val allocations: List<WalkInAllocation>?,
    val applyEarlySurcharge: Boolean?,
    val bookerIdentityId: String? = null,
    val paymentMode: String? = null,
    val processCaseId: String? = null,
)
