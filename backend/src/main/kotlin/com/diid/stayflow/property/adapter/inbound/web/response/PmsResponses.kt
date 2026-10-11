package com.diid.stayflow.property.adapter.inbound.web.response

import java.time.Instant
import java.time.LocalDate

data class PmsSyncCountsResponse(
    val created: Int,
    val updated: Int,
    val unchanged: Int,
)

data class PmsSyncStatusResponse(
    val syncedAt: Instant?,
    val currency: String?,
)

data class PmsStatusChangeResponse(
    val roomName: String,
    val from: String,
    val to: String,
)

data class PmsReconcileResponse(
    val changed: List<PmsStatusChangeResponse>,
    val unchanged: Int,
    val unmatched: List<String>,
)

data class PmsHoldsResponse(
    val inHouse: List<PmsInHouseHoldResponse>,
    val awaitingBookings: List<PmsBookingHoldResponse>,
    val deposits: List<PmsDepositHoldResponse>,
    val balances: List<PmsBalanceHoldResponse>,
    val openCashShift: PmsCashShiftHoldResponse?,
    val debts: List<PmsDebtHoldResponse>,
)

data class PmsInHouseHoldResponse(
    val rooms: List<String>,
    val bookingId: String?,
    val bookingCode: String?,
    val reservationId: String,
    val stayCode: String?,
    val due: Long?,
)

data class PmsBookingHoldResponse(
    val bookingId: String,
    val bookingCode: String,
)

data class PmsDepositHoldResponse(
    val bookingId: String,
    val bookingCode: String,
    val paid: Long,
)

data class PmsBalanceHoldResponse(
    val folioId: String,
    val bookingId: String?,
    val bookingCode: String?,
    val reservationId: String?,
    val stayCode: String?,
    val balance: Long,
)

data class PmsCashShiftHoldResponse(
    val shiftId: String,
    val businessDate: LocalDate,
    val sequence: Int,
)

data class PmsDebtHoldResponse(
    val debtId: String,
    val code: String,
    val kind: String,
    val partyName: String,
    val remaining: Long,
)
