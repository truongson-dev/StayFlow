package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.UpdateItemCommand
import com.diid.stayflow.inventory.application.port.inbound.UpdateItemUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.model.ItemDetails
import com.diid.stayflow.inventory.domain.model.ItemGroup
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository

class UpdateItemService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val items: CatalogItemRepository,
    private val audit: InventoryAudit,
) : UpdateItemUseCase {
    override fun execute(command: UpdateItemCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.ITEM_MANAGE, write = true)
                val stored =
                    items.findAll(scope.id, listOf(command.itemId), lock = true).singleOrNull() ?: missing("Catalog item not found")
                val current = stored.details
                val details =
                    ItemDetails.of(
                        stored.type,
                        command.name ?: current.name,
                        command.group?.let { parseEnum(ItemGroup.entries, it, "group") } ?: current.group,
                        command.unit ?: current.unit,
                        command.price ?: current.price,
                        command.hasVat ?: current.hasVat,
                        command.lowThreshold ?: current.lowThreshold,
                    )
                val revised = stored.revise(details, command.active ?: stored.active, scope.now)
                items.update(revised)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "inventory.item.updated",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "catalog_item",
                        revised.id,
                        scope.now,
                        before = stored.auditSnapshot(),
                        after = revised.auditSnapshot(),
                    ),
                )
                revised.result()
            }
        }
}
