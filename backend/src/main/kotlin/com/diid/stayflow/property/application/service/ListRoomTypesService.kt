package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ListRoomTypesUseCase
import com.diid.stayflow.property.application.query.ListResourcesQuery
import com.diid.stayflow.property.application.query.ListRoomTypesQuery
import com.diid.stayflow.property.application.result.PropertyPage
import com.diid.stayflow.property.application.result.RoomTypeResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository

class ListRoomTypesService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomTypeRepository,
) : ListRoomTypesUseCase {
    override fun execute(input: ListRoomTypesQuery): PropertyPage<RoomTypeResult> =
        workflow
            .list(
                ListResourcesQuery(input.actor, input.accommodationId, CatalogKind.ROOM_TYPE, input.active, input.pagination),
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
