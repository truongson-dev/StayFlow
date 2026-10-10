package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.UpdateSupplierCommand
import com.diid.stayflow.inventory.application.port.inbound.UpdateSupplierUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.model.SupplierDetails
import com.diid.stayflow.inventory.domain.port.outbound.SupplierRepository

class UpdateSupplierService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val suppliers: SupplierRepository,
    private val directory: SupplierDirectory,
    private val audit: InventoryAudit,
) : UpdateSupplierUseCase {
    override fun execute(command: UpdateSupplierCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.SUPPLIER_MANAGE, write = true)
                val stored =
                    suppliers.find(scope.id, command.supplierId, lock = true)
                        ?: com.diid.stayflow.inventory.domain.exception
                            .missing("Supplier not found")
                val current = stored.details
                val details =
                    SupplierDetails.of(
                        command.name ?: current.name,
                        command.phone.or(current.phone),
                        command.email.or(current.email),
                        command.taxCode.or(current.taxCode),
                        command.address.or(current.address),
                        command.note.or(current.note),
                    )
                val revised = stored.revise(details, command.active ?: stored.active, scope.now)
                suppliers.update(revised)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "inventory.supplier.updated",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "supplier",
                        revised.id,
                        scope.now,
                        before = stored.auditSnapshot(),
                        after = revised.auditSnapshot(),
                        details =
                            mapOf(
                                "changedPrivateFields" to
                                    listOfNotNull(
                                        "phone".takeIf { current.phone != details.phone },
                                        "email".takeIf { current.email != details.email },
                                        "taxCode".takeIf { current.taxCode != details.taxCode },
                                        "address".takeIf { current.address != details.address },
                                        "note".takeIf { current.note != details.note },
                                    ),
                            ),
                    ),
                )
                directory.result(revised)
            }
        }
}
