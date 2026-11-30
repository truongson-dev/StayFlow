package com.diid.stayflow.property.adapter.inbound.web.mapper

import com.diid.stayflow.property.adapter.inbound.web.request.PmsHotelRequest
import com.diid.stayflow.property.adapter.inbound.web.request.PmsRoomStatusesRequest
import com.diid.stayflow.property.adapter.inbound.web.request.PmsRoomTypesRequest
import com.diid.stayflow.property.adapter.inbound.web.request.PmsRoomsRequest
import com.diid.stayflow.property.adapter.inbound.web.response.PmsBalanceHoldResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PmsBookingHoldResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PmsCashShiftHoldResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PmsDebtHoldResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PmsDepositHoldResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PmsHoldsResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PmsInHouseHoldResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PmsReconcileResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PmsStatusChangeResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PmsSyncCountsResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PmsSyncStatusResponse
import com.diid.stayflow.property.application.command.PmsRoomInput
import com.diid.stayflow.property.application.command.PmsRoomStatusInput
import com.diid.stayflow.property.application.command.PmsRoomTypeInput
import com.diid.stayflow.property.application.command.PmsStayInput
import com.diid.stayflow.property.application.command.PmsSyncScope
import com.diid.stayflow.property.application.command.ReconcilePmsRoomStatusesCommand
import com.diid.stayflow.property.application.command.SyncPmsHotelCommand
import com.diid.stayflow.property.application.command.SyncPmsRoomTypesCommand
import com.diid.stayflow.property.application.command.SyncPmsRoomsCommand
import com.diid.stayflow.property.application.result.PmsHoldsResult
import com.diid.stayflow.property.application.result.PmsReconcileResult
import com.diid.stayflow.property.application.result.PmsSyncCounts
import com.diid.stayflow.property.application.result.PmsSyncStatusResult
import com.diid.stayflow.property.domain.model.PropertyActor

class PmsWebMapper {
    fun holds(result: PmsHoldsResult) =
        PmsHoldsResponse(
            result.inHouse.map { PmsInHouseHoldResponse(it.rooms, it.bookingId, it.bookingCode, it.reservationId, it.stayCode, it.due) },
            result.awaitingBookings.map { PmsBookingHoldResponse(it.bookingId, it.bookingCode) },
            result.deposits.map { PmsDepositHoldResponse(it.bookingId, it.bookingCode, it.paid) },
            result.balances.map {
                PmsBalanceHoldResponse(it.folioId, it.bookingId, it.bookingCode, it.reservationId, it.stayCode, it.balance)
            },
            result.openCashShift?.let { PmsCashShiftHoldResponse(it.shiftId, it.businessDate, it.sequence) },
            result.debts.map { PmsDebtHoldResponse(it.debtId, it.code, it.kind, it.partyName, it.remaining) },
        )

    fun counts(result: PmsSyncCounts) = PmsSyncCountsResponse(result.created, result.updated, result.unchanged)

    fun status(result: PmsSyncStatusResult) = PmsSyncStatusResponse(result.syncedAt, result.currency)

    fun reconcile(result: PmsReconcileResult) =
        PmsReconcileResponse(
            result.changed.map {
                PmsStatusChangeResponse(it.roomName, it.from, it.to)
            },
            result.unchanged,
            result.unmatched,
        )

    fun hotel(
        actor: PropertyActor,
        id: String,
        r: PmsHotelRequest,
    ) = SyncPmsHotelCommand(PmsSyncScope(actor, id), r.name, r.code, r.type, r.address, r.hotline, r.email)

    fun types(
        actor: PropertyActor,
        id: String,
        r: PmsRoomTypesRequest,
    ) = SyncPmsRoomTypesCommand(
        PmsSyncScope(actor, id),
        r.items.map {
            PmsRoomTypeInput(it.code, it.name, it.standardAdult, it.standardChildren, it.maxAdult, it.maxChildren)
        },
    )

    fun rooms(
        actor: PropertyActor,
        id: String,
        r: PmsRoomsRequest,
    ) = SyncPmsRoomsCommand(
        PmsSyncScope(actor, id),
        r.items.map {
            PmsRoomInput(it.code, it.name, it.type, it.floor, it.status)
        },
        r.currency,
    )

    fun statuses(
        actor: PropertyActor,
        id: String,
        r: PmsRoomStatusesRequest,
    ) = ReconcilePmsRoomStatusesCommand(
        PmsSyncScope(actor, id),
        r.items.map {
            PmsRoomStatusInput(
                it.roomName,
                it.status,
                it.stay?.let { stay ->
                    PmsStayInput(stay.accountId, stay.bookingId, stay.roomStayId)
                },
            )
        },
    )
}
