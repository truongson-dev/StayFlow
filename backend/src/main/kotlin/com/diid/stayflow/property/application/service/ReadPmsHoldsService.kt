package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ReadPmsHoldsUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyStayReferences
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.query.PmsHoldsQuery
import com.diid.stayflow.property.application.result.PmsBalanceHoldResult
import com.diid.stayflow.property.application.result.PmsBookingHoldResult
import com.diid.stayflow.property.application.result.PmsCashShiftHoldResult
import com.diid.stayflow.property.application.result.PmsDebtHoldResult
import com.diid.stayflow.property.application.result.PmsDepositHoldResult
import com.diid.stayflow.property.application.result.PmsHoldsResult
import com.diid.stayflow.property.application.result.PmsInHouseHoldResult
import com.diid.stayflow.property.domain.exception.missing
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class ReadPmsHoldsService(
    private val work: PropertyUnitOfWork,
    private val selection: PmsProfileSelection,
    private val rooms: RoomRepository,
    private val references: PropertyStayReferences,
) : ReadPmsHoldsUseCase {
    override fun execute(query: PmsHoldsQuery): PmsHoldsResult =
        work.execute {
            val holds = selection.holds(query.actor, query.accommodationId)
            val codes =
                references.codes(
                    query.accommodationId,
                    holds.inHouse.mapNotNull { it.bookingId } + holds.balances.mapNotNull { it.bookingId },
                    holds.inHouse.flatMap { it.reservationIds } + holds.balances.flatMap { it.reservationIds },
                )
            PmsHoldsResult(
                holds.inHouse.map { due ->
                    PmsInHouseHoldResult(
                        due.roomIds.map { rooms.find(query.accommodationId, it)?.code ?: missing() },
                        due.bookingId,
                        due.bookingId?.let(codes.bookings::get),
                        due.reservationIds.first(),
                        codes.stays[due.reservationIds.first()],
                        due.due,
                    )
                },
                holds.pendingBookings.map { PmsBookingHoldResult(it.bookingId, it.bookingCode) },
                holds.deposits.map { PmsDepositHoldResult(it.bookingId, it.bookingCode, it.paid) },
                holds.balances.map { balance ->
                    PmsBalanceHoldResult(
                        balance.folioId,
                        balance.bookingId,
                        balance.bookingId?.let(codes.bookings::get),
                        balance.reservationIds.firstOrNull(),
                        balance.reservationIds.firstOrNull()?.let(codes.stays::get),
                        balance.balance,
                    )
                },
                holds.openCashShift?.let { PmsCashShiftHoldResult(it.shiftId, it.businessDate, it.sequence) },
                holds.debts.map { PmsDebtHoldResult(it.debtId, it.code, it.kind, it.partyName, it.remaining) },
            )
        }
}
