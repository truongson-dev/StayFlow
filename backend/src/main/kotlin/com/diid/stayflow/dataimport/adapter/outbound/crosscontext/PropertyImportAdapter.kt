package com.diid.stayflow.dataimport.adapter.outbound.crosscontext

import com.diid.stayflow.dataimport.application.port.outbound.ImportAccommodations
import com.diid.stayflow.dataimport.application.port.outbound.ImportCatalog
import com.diid.stayflow.dataimport.domain.model.CatalogFacts
import com.diid.stayflow.dataimport.domain.model.FloorFact
import com.diid.stayflow.dataimport.domain.model.RoomFact
import com.diid.stayflow.dataimport.domain.model.RoomTypeFact
import com.diid.stayflow.property.application.command.FloorDetails
import com.diid.stayflow.property.application.command.RoomDetails
import com.diid.stayflow.property.application.command.RoomTypeDetails
import com.diid.stayflow.property.application.command.UpsertFloorCommand
import com.diid.stayflow.property.application.command.UpsertRoomCommand
import com.diid.stayflow.property.application.command.UpsertRoomTypeCommand
import com.diid.stayflow.property.application.port.inbound.ListCatalogUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.UpsertFloorUseCase
import com.diid.stayflow.property.application.port.inbound.UpsertRoomTypeUseCase
import com.diid.stayflow.property.application.port.inbound.UpsertRoomUseCase
import com.diid.stayflow.property.application.result.FloorResult
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.application.result.RoomTypeResult

class PropertyImportAccommodationsAdapter(
    private val modes: ReadAccommodationPmsModeUseCase,
) : ImportAccommodations {
    override fun isNative(accommodationId: String): Boolean = dataImportContext { modes.execute(accommodationId).native }
}

class PropertyImportAdapter(
    private val catalog: ListCatalogUseCase,
    private val floors: UpsertFloorUseCase,
    private val roomTypes: UpsertRoomTypeUseCase,
    private val rooms: UpsertRoomUseCase,
) : ImportCatalog {
    override fun load(accommodationId: String): CatalogFacts =
        dataImportContext {
            val all = catalog.execute(accommodationId)
            CatalogFacts(all.floors.map { it.fact() }, all.roomTypes.map { it.fact() }, all.rooms.map { it.fact() }, all.readyRoomStatusId)
        }

    override fun saveFloor(
        accommodationId: String,
        existingId: String?,
        code: String,
        name: String,
        order: Int,
    ): FloorFact =
        dataImportContext { floors.execute(UpsertFloorCommand(accommodationId, existingId, FloorDetails(code, name, order))).fact() }

    override fun saveRoomType(
        accommodationId: String,
        existingId: String?,
        code: String,
        name: String,
        standardAdult: Int,
        standardChildren: Int,
        maxAdult: Int,
        maxChildren: Int,
    ): RoomTypeFact =
        dataImportContext {
            roomTypes
                .execute(
                    UpsertRoomTypeCommand(
                        accommodationId,
                        existingId,
                        RoomTypeDetails(code, name, standardAdult, standardChildren, maxAdult, maxChildren),
                    ),
                ).fact()
        }

    override fun saveRoom(
        accommodationId: String,
        existingId: String?,
        code: String,
        name: String?,
        roomTypeId: String,
        floorId: String,
        roomStatusId: String,
    ): RoomFact =
        dataImportContext {
            rooms.execute(UpsertRoomCommand(accommodationId, existingId, RoomDetails(code, name, roomTypeId, floorId, roomStatusId))).fact()
        }

    private fun FloorResult.fact() = FloorFact(id, code, name, sortOrder, isActive)

    private fun RoomTypeResult.fact() = RoomTypeFact(id, code, name, standardAdult, standardChildren, maxAdult, maxChildren, isActive)

    private fun RoomResult.fact() = RoomFact(id, code, name, roomTypeId, floorId, roomStatusId, isActive)
}
