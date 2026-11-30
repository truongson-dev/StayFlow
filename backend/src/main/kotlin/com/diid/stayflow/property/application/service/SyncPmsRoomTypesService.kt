package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.SyncPmsRoomTypesCommand
import com.diid.stayflow.property.application.port.inbound.SyncPmsRoomTypesUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.PmsSyncCounts
import com.diid.stayflow.property.domain.model.RoomType
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository
import com.diid.stayflow.property.domain.service.PmsCatalogPolicy
import java.time.Clock
import java.util.UUID

class SyncPmsRoomTypesService(
    private val work: PropertyUnitOfWork,
    private val access: PmsSyncAccess,
    private val types: RoomTypeRepository,
    private val policy: PmsCatalogPolicy,
    private val clock: Clock,
    private val writer: PmsCatalogWriter,
) : SyncPmsRoomTypesUseCase {
    override fun execute(input: SyncPmsRoomTypesCommand): PmsSyncCounts =
        work.execute {
            access.requireCatalog(input.scope)
            policy.requireDistinct(input.items.map { it.name })
            policy.requireDistinct(input.items.map { it.code?.takeIf(String::isNotBlank) ?: it.name })
            val catalog = types.list(input.scope.accommodationId, null, 0, Int.MAX_VALUE).toMutableList()
            var created = 0
            var updated = 0
            var unchanged = 0
            input.items.forEach { item ->
                val before = policy.match(catalog, item.code, item.name) { it.name }
                val code = item.code?.trim()?.takeIf(String::isNotBlank) ?: before?.code ?: policy.key(item.name)
                if (before == null) {
                    val row =
                        RoomType.create(
                            UUID.randomUUID().toString(),
                            input.scope.accommodationId,
                            code,
                            policy.key(item.name),
                            item.standardAdult,
                            item.standardChildren,
                            item.maxAdult,
                            item.maxChildren,
                            clock.instant(),
                        )
                    catalog += writer.save(input.scope, types, row, creating = true)
                    created++
                } else {
                    fun changed(at: java.time.Instant) =
                        before.changeDetails(
                            code,
                            policy.key(item.name),
                            item.standardAdult,
                            item.standardChildren,
                            item.maxAdult,
                            item.maxChildren,
                            at,
                        )
                    if (changed(before.updatedAt) ==
                        before
                    ) {
                        unchanged++
                    } else {
                        writer.save(input.scope, types, changed(clock.instant()))
                        updated++
                    }
                }
            }
            PmsSyncCounts(created, updated, unchanged)
        }
}
