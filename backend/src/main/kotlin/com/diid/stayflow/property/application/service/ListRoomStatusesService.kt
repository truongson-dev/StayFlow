package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ListRoomStatusesUseCase
import com.diid.stayflow.property.application.query.ListResourcesQuery
import com.diid.stayflow.property.application.query.ListRoomStatusesQuery
import com.diid.stayflow.property.application.result.PropertyPage
import com.diid.stayflow.property.application.result.RoomStatusResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository

class ListRoomStatusesService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomStatusRepository,
) : ListRoomStatusesUseCase {
    override fun execute(input: ListRoomStatusesQuery): PropertyPage<RoomStatusResult> =
        workflow
            .list(
                ListResourcesQuery(input.actor, input.accommodationId, CatalogKind.ROOM_STATUS, input.active, input.pagination),
                repository,
            ).let {
                PropertyPage(
                    it.items.map { item ->
                        item.toResult()
                    },
                    it.page,
                    it.size,
                    it.hasNext,
                )
            }
}
