package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ListFloorsUseCase
import com.diid.stayflow.property.application.query.ListFloorsQuery
import com.diid.stayflow.property.application.query.ListResourcesQuery
import com.diid.stayflow.property.application.result.FloorResult
import com.diid.stayflow.property.application.result.PropertyPage
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.port.outbound.FloorRepository

class ListFloorsService(
    private val workflow: CatalogWorkflow,
    private val repository: FloorRepository,
) : ListFloorsUseCase {
    override fun execute(input: ListFloorsQuery): PropertyPage<FloorResult> =
        workflow
            .list(
                ListResourcesQuery(input.actor, input.accommodationId, CatalogKind.FLOOR, input.active, input.pagination),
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
