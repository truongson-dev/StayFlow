package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.CreateSupplierCommand
import com.diid.stayflow.inventory.application.port.inbound.CreateSupplierUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryCodeKind
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.model.Supplier
import com.diid.stayflow.inventory.domain.model.SupplierDetails
import com.diid.stayflow.inventory.domain.port.outbound.SupplierRepository
import java.util.UUID

class CreateSupplierService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val suppliers: SupplierRepository,
    private val codes: InventoryCodes,
    private val audit: InventoryAudit,
) : CreateSupplierUseCase {
    override fun execute(command: CreateSupplierCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.SUPPLIER_MANAGE, write = true)
                val details =
                    SupplierDetails.of(command.name, command.phone, command.email, command.taxCode, command.address, command.note)
                val supplier =
                    Supplier.register(
                        UUID.randomUUID().toString(),
                        scope.id,
                        codes.next(scope, InventoryCodeKind.SUPPLIER, InventoryCodes.SUPPLIER),
                        details,
                        scope.now,
                    )
                suppliers.insert(supplier)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "inventory.supplier.created",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "supplier",
                        supplier.id,
                        scope.now,
                        before = emptyMap(),
                        after = supplier.auditSnapshot(),
                    ),
                )
                supplier.result(0)
            }
        }
}
