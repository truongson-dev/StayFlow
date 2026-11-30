package com.diid.stayflow.property.application.result

import java.time.Instant
import java.time.LocalDate

data class PmsSyncCounts(
    val created: Int = 0,
    val updated: Int = 0,
    val unchanged: Int = 0,
)

data class PmsRoomStatusChange(
    val roomName: String,
    val from: String,
    val to: String,
)

data class PmsReconcileResult(
    val changed: List<PmsRoomStatusChange>,
    val unchanged: Int,
    val unmatched: List<String>,
)

/** Everything StayFlow still holds that blocks leaving native mode, each item named so the owner can open it. */
data class PmsHoldsResult(
    val inHouse: List<PmsInHouseHoldResult>,
    val awaitingBookings: List<PmsBookingHoldResult>,
    val deposits: List<PmsDepositHoldResult>,
    val balances: List<PmsBalanceHoldResult>,
    val openCashShift: PmsCashShiftHoldResult?,
    val debts: List<PmsDebtHoldResult>,
)

/**
 * Rooms in house on one folio. [bookingId] is null for walk-ins, whose [reservationId] (first stay) and [stayCode]
 * identify them.
 */
data class PmsInHouseHoldResult(
    val rooms: List<String>,
    val bookingId: String?,
    val bookingCode: String?,
    val reservationId: String,
    val stayCode: String?,
    val due: Long?,
)

data class PmsBookingHoldResult(
    val bookingId: String,
    val bookingCode: String,
)

data class PmsDepositHoldResult(
    val bookingId: String,
    val bookingCode: String,
    val paid: Long,
)

/** Open money of a cancelled, no-show or checked-out booking, or of departed walk-ins; [balance] < 0 is owed to the guest. */
data class PmsBalanceHoldResult(
    val folioId: String,
    val bookingId: String?,
    val bookingCode: String?,
    val reservationId: String?,
    val stayCode: String?,
    val balance: Long,
)

data class PmsCashShiftHoldResult(
    val shiftId: String,
    val businessDate: LocalDate,
    val sequence: Int,
)

data class PmsDebtHoldResult(
    val debtId: String,
    val code: String,
    val kind: String,
    val partyName: String,
    val remaining: Long,
)

/** When the catalog was last imported whole from the external PMS and the currency it showed; both null before the first. */
data class PmsSyncStatusResult(
    val syncedAt: Instant?,
    val currency: String?,
)
