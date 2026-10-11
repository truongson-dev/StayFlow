package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.CreateItemCommand
import com.diid.stayflow.inventory.application.port.inbound.CreateItemUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryCodeKind
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.model.CatalogItem
import com.diid.stayflow.inventory.domain.model.ItemDetails
import com.diid.stayflow.inventory.domain.model.ItemGroup
import com.diid.stayflow.inventory.domain.model.ItemType
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository
import java.util.UUID

class CreateItemService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val items: CatalogItemRepository,
    private val codes: InventoryCodes,
    private val audit: InventoryAudit,
) : CreateItemUseCase {
    override fun execute(command: CreateItemCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.ITEM_MANAGE, write = true)
                val type = parseEnum(ItemType.entries, command.type, "type")
                val details =
                    ItemDetails.of(
                        type,
                        command.name,
                        parseEnum(ItemGroup.entries, command.group, "group"),
                        command.unit,
                        command.price,
                        command.hasVat ?: true,
                        command.lowThreshold ?: 0,
                    )
                val item =
                    CatalogItem.create(
                        UUID.randomUUID().toString(),
                        scope.id,
                        codes.next(scope, InventoryCodeKind.ITEM, InventoryCodes.ITEM),
                        type,
                        details,
                        scope.now,
                    )
                items.insert(item)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "inventory.item.created",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "catalog_item",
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
