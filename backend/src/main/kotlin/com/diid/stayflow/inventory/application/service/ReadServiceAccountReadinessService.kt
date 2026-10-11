package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ReadServiceAccountReadinessUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.port.outbound.ServiceAccountReadinessReader
import com.diid.stayflow.inventory.application.query.ServiceAccountReadinessQuery

class ReadServiceAccountReadinessService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val reader: ServiceAccountReadinessReader,
) : ReadServiceAccountReadinessUseCase {
    override fun execute(query: ServiceAccountReadinessQuery) =
        inventoryOperation {
            work.execute {
                access.system(query.accommodationId)
                reader.read(query)
            }
        }
}
