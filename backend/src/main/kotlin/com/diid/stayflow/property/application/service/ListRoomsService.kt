package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ListRoomsUseCase
import com.diid.stayflow.property.application.query.ListResourcesQuery
import com.diid.stayflow.property.application.query.ListRoomsQuery
import com.diid.stayflow.property.application.result.PropertyPage
import com.diid.stayflow.property.application.result.RoomResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class ListRoomsService(
    private val workflow: CatalogWorkflow,
    private val repository: RoomRepository,
) : ListRoomsUseCase {
    override fun execute(input: ListRoomsQuery): PropertyPage<RoomResult> =
        workflow
            .list(
                ListResourcesQuery(input.actor, input.accommodationId, CatalogKind.ROOM, input.active, input.pagination),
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
