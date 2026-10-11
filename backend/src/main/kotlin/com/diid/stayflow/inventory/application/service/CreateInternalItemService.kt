package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.CreateInternalItemCommand
import com.diid.stayflow.inventory.application.port.inbound.CreateInternalItemUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryCodeKind
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.model.InternalItem
import com.diid.stayflow.inventory.domain.model.InternalItemDetails
import com.diid.stayflow.inventory.domain.model.InternalItemGroup
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.InternalItemRepository
import java.util.UUID

class CreateInternalItemService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val items: InternalItemRepository,
    private val codes: InventoryCodes,
    private val audit: InventoryAudit,
) : CreateInternalItemUseCase {
    override fun execute(command: CreateInternalItemCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.ITEM_MANAGE, write = true)
                val details =
                    InternalItemDetails.of(
                        command.name,
                        parseEnum(InternalItemGroup.entries, command.group, "group"),
                        command.unit,
                        command.lowThreshold ?: 0,
                    )
                val item =
                    InternalItem.create(
                        UUID.randomUUID().toString(),
                        scope.id,
                        codes.next(scope, InventoryCodeKind.INTERNAL_ITEM, InventoryCodes.INTERNAL_ITEM),
                        details,
                        scope.now,
                    )
                items.insert(item)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "inventory.internal_item.created",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "internal_item",
                        item.id,
                        scope.now,
                        before = emptyMap(),
                        after = item.auditSnapshot(),
                    ),
                )
                item.result()
            }
        }
}
