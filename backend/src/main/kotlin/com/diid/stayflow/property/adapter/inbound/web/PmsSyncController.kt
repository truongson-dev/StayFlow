package com.diid.stayflow.property.adapter.inbound.web

import com.diid.stayflow.property.adapter.inbound.web.mapper.PmsWebMapper
import com.diid.stayflow.property.adapter.inbound.web.request.PmsHotelRequest
import com.diid.stayflow.property.adapter.inbound.web.request.PmsRoomStatusesRequest
import com.diid.stayflow.property.adapter.inbound.web.request.PmsRoomTypesRequest
import com.diid.stayflow.property.adapter.inbound.web.request.PmsRoomsRequest
import com.diid.stayflow.property.application.port.inbound.ReadPmsSyncStatusUseCase
import com.diid.stayflow.property.application.port.inbound.ReconcilePmsRoomStatusesUseCase
import com.diid.stayflow.property.application.port.inbound.SyncPmsHotelUseCase
import com.diid.stayflow.property.application.port.inbound.SyncPmsRoomTypesUseCase
import com.diid.stayflow.property.application.port.inbound.SyncPmsRoomsUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.application.query.PmsSyncStatusQuery
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/property/accommodations/{accommodationId}/pms-sync")
class PmsSyncController(
    private val identity: PropertyIdentity,
    private val mapper: PmsWebMapper,
    private val hotel: SyncPmsHotelUseCase,
    private val types: SyncPmsRoomTypesUseCase,
    private val rooms: SyncPmsRoomsUseCase,
    private val statuses: ReconcilePmsRoomStatusesUseCase,
    private val status: ReadPmsSyncStatusUseCase,
) {
    /** When the catalog was last imported whole from the PMS, by any device, and the currency the PMS showed. */
    @GetMapping("/status")
    fun status(
        @PathVariable accommodationId: String,
    ) = mapper.status(status.execute(PmsSyncStatusQuery(identity.current(), accommodationId)))

    @PostMapping("/hotel-info")
    fun hotel(
        @PathVariable accommodationId: String,
        @Valid @RequestBody request: PmsHotelRequest,
    ) = mapper.counts(hotel.execute(mapper.hotel(identity.current(), accommodationId, request)))

    @PostMapping("/room-types")
    fun types(
        @PathVariable accommodationId: String,
        @Valid @RequestBody request: PmsRoomTypesRequest,
    ) = mapper.counts(types.execute(mapper.types(identity.current(), accommodationId, request)))

    @PostMapping("/rooms")
    fun rooms(
        @PathVariable accommodationId: String,
        @Valid @RequestBody request: PmsRoomsRequest,
    ) = mapper.counts(rooms.execute(mapper.rooms(identity.current(), accommodationId, request)))

    @PostMapping("/room-statuses")
    fun statuses(
        @PathVariable accommodationId: String,
        @Valid @RequestBody request: PmsRoomStatusesRequest,
    ) = mapper.reconcile(statuses.execute(mapper.statuses(identity.current(), accommodationId, request)))
}
