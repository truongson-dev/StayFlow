package com.diid.stayflow.dataimport.adapter.outbound.crosscontext

import com.diid.stayflow.dataimport.application.port.outbound.ImportInventory
import com.diid.stayflow.dataimport.domain.model.ItemFact
import com.diid.stayflow.dataimport.domain.model.SupplierFact
import com.diid.stayflow.inventory.application.command.CreateItemCommand
import com.diid.stayflow.inventory.application.command.CreateSupplierCommand
import com.diid.stayflow.inventory.application.command.FieldUpdate
import com.diid.stayflow.inventory.application.command.UpdateItemCommand
import com.diid.stayflow.inventory.application.command.UpdateSupplierCommand
import com.diid.stayflow.inventory.application.port.inbound.CreateItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.CreateSupplierUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListItemsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListSuppliersUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateSupplierUseCase
import com.diid.stayflow.inventory.application.query.ListItemsQuery
import com.diid.stayflow.inventory.application.query.ListSuppliersQuery
import com.diid.stayflow.inventory.application.result.CatalogItemResult
import com.diid.stayflow.inventory.application.result.InventoryPageResult
import com.diid.stayflow.inventory.application.result.SupplierResult

class InventoryImportAdapter(
    private val listItems: ListItemsUseCase,
    private val createItem: CreateItemUseCase,
    private val updateItem: UpdateItemUseCase,
    private val listSuppliers: ListSuppliersUseCase,
    private val createSupplier: CreateSupplierUseCase,
    private val updateSupplier: UpdateSupplierUseCase,
) : ImportInventory {
    override fun items(accommodationId: String): List<ItemFact> =
        dataImportContext {
            all {
                listItems.execute(
                    ListItemsQuery(accommodationId, null, null, null, null, it, PAGE_SIZE),
                )
            }.map { it.fact() }
        }

    override fun suppliers(accommodationId: String): List<SupplierFact> =
        dataImportContext {
            all {
                listSuppliers.execute(
                    ListSuppliersQuery(accommodationId, null, null, it, PAGE_SIZE),
                )
            }.map { it.fact() }
        }

    override fun createItem(
        accommodationId: String,
        name: String,
        type: String,
        group: String,
        unit: String?,
        price: Long,
        hasVat: Boolean?,
        lowThreshold: Int?,
    ): ItemFact =
        dataImportContext {
            createItem.execute(CreateItemCommand(accommodationId, name, type, group, unit, price, hasVat, lowThreshold)).fact()
        }

    override fun updateItem(
        accommodationId: String,
        id: String,
        name: String?,
        group: String?,
        unit: String?,
        price: Long?,
        hasVat: Boolean?,
        lowThreshold: Int?,
    ): ItemFact =
        dataImportContext {
            updateItem.execute(UpdateItemCommand(accommodationId, id, name, group, unit, price, hasVat, lowThreshold, null)).fact()
        }

    override fun createSupplier(
        accommodationId: String,
        name: String,
        phone: String?,
        email: String?,
        taxCode: String?,
        address: String?,
        note: String?,
    ): SupplierFact =
        dataImportContext {
            createSupplier
                .execute(
                    CreateSupplierCommand(accommodationId, name, phone, email, taxCode, address, note),
                ).fact()
        }

    override fun updateSupplier(
        accommodationId: String,
        id: String,
        name: String?,
        phone: String?,
        email: String?,
        taxCode: String?,
        address: String?,
        note: String?,
    ): SupplierFact =
        dataImportContext {
            updateSupplier
                .execute(
                    UpdateSupplierCommand(
                        accommodationId,
                        id,
                        name,
                        phone?.let { FieldUpdate(it) },
                        email?.let { FieldUpdate(it) },
                        taxCode?.let { FieldUpdate(it) },
                        address?.let { FieldUpdate(it) },
                        note?.let { FieldUpdate(it) },
                        null,
                    ),
                ).fact()
        }

    /** Pages are finite: each call moves one page forward until the context reports no next page. */
    private fun <T> all(read: (Int) -> InventoryPageResult<T>): List<T> {
        val items = mutableListOf<T>()
        var page = 0
        do {
            val result = read(page++)
            items += result.items
        } while (result.hasNext)
        return items
    }

    private fun CatalogItemResult.fact() = ItemFact(id, code, name, type, group, unit, price, hasVat, lowThreshold, active)

    private fun SupplierResult.fact() = SupplierFact(id, code, name, phone, email, taxCode, address, note, active)

    private companion object {
        const val PAGE_SIZE = 100
    }
}
