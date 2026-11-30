package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ListCatalogUseCase
import com.diid.stayflow.property.application.port.inbound.ListFloorsUseCase
import com.diid.stayflow.property.application.port.inbound.ListRoomStatusesUseCase
import com.diid.stayflow.property.application.port.inbound.ListRoomTypesUseCase
import com.diid.stayflow.property.application.port.inbound.ListRoomsUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.application.query.ListFloorsQuery
import com.diid.stayflow.property.application.query.ListRoomStatusesQuery
import com.diid.stayflow.property.application.query.ListRoomTypesQuery
import com.diid.stayflow.property.application.query.ListRoomsQuery
import com.diid.stayflow.property.application.query.PageQuery
import com.diid.stayflow.property.application.result.CatalogResult
import com.diid.stayflow.property.application.result.PropertyPage

class ListCatalogService(
    private val identity: PropertyIdentity,
    private val floors: ListFloorsUseCase,
    private val roomTypes: ListRoomTypesUseCase,
    private val rooms: ListRoomsUseCase,
    private val statuses: ListRoomStatusesUseCase,
) : ListCatalogUseCase {
    override fun execute(accommodationId: String): CatalogResult =
        propertyContextOperation {
            val actor = identity.current()
            CatalogResult(
                all { floors.execute(ListFloorsQuery(actor, accommodationId, null, it)) },
                all { roomTypes.execute(ListRoomTypesQuery(actor, accommodationId, null, it)) },
                all { rooms.execute(ListRoomsQuery(actor, accommodationId, null, it)) },
                all { statuses.execute(ListRoomStatusesQuery(actor, accommodationId, true, it)) }
                    .singleOrNull { it.code == READY }
                    ?.id,
            )
        }

    /** Pages are finite: each call moves one page forward until the repository reports no next page. */
    private fun <T> all(read: (PageQuery) -> PropertyPage<T>): List<T> {
        val items = mutableListOf<T>()
        var page = 0
        do {
            val result = read(PageQuery(page++, PAGE_SIZE))
            items += result.items
        } while (result.hasNext)
        return items
    }

    private companion object {
        const val READY = "READY"
        const val PAGE_SIZE = 100
    }
}
