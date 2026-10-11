package com.diid.stayflow.dataimport.application.port.outbound

import com.diid.stayflow.dataimport.domain.model.CatalogFacts
import com.diid.stayflow.dataimport.domain.model.FloorFact
import com.diid.stayflow.dataimport.domain.model.ItemFact
import com.diid.stayflow.dataimport.domain.model.RateFact
import com.diid.stayflow.dataimport.domain.model.RoomFact
import com.diid.stayflow.dataimport.domain.model.RoomTypeFact
import com.diid.stayflow.dataimport.domain.model.SupplierFact

data class ImportActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

fun interface ImportIdentity {
    fun current(): ImportActor
}

/** Authorization owns scope: the owner of the accommodation, or available staff of it holding the permission. */
interface ImportAuthorization {
    fun require(
        actor: ImportActor,
        accommodationId: String,
        permission: String,
    )
}

/** Whether StayFlow itself is the accommodation's PMS; throws a not-found failure for a missing accommodation. */
fun interface ImportAccommodations {
    fun isNative(accommodationId: String): Boolean
}

/** Property: floors, room types and rooms, always through the use cases the catalog screens use. */
interface ImportCatalog {
    fun load(accommodationId: String): CatalogFacts

    fun saveFloor(
        accommodationId: String,
        existingId: String?,
        code: String,
        name: String,
        order: Int,
    ): FloorFact

    /** The saved room type carries no rate: prices are Pricing's. */
    fun saveRoomType(
        accommodationId: String,
        existingId: String?,
        code: String,
        name: String,
        standardAdult: Int,
        standardChildren: Int,
        maxAdult: Int,
        maxChildren: Int,
    ): RoomTypeFact

    fun saveRoom(
        accommodationId: String,
        existingId: String?,
        code: String,
        name: String?,
        roomTypeId: String,
        floorId: String,
        roomStatusId: String,
    ): RoomFact
}

/** Pricing: the four prices of a room type. */
interface ImportRates {
    /** Rates by room type id; a room type without a price is absent. */
    fun load(accommodationId: String): Map<String, RateFact>

    fun save(
        accommodationId: String,
        roomTypeId: String,
        rate: RateFact,
    )
}

/** Inventory: the front catalog items and the suppliers. A null update value keeps the stored one. */
interface ImportInventory {
    fun items(accommodationId: String): List<ItemFact>

    fun suppliers(accommodationId: String): List<SupplierFact>

    fun createItem(
        accommodationId: String,
        name: String,
        type: String,
        group: String,
        unit: String?,
        price: Long,
        hasVat: Boolean?,
        lowThreshold: Int?,
    ): ItemFact

    fun updateItem(
        accommodationId: String,
        id: String,
        name: String?,
        group: String?,
        unit: String?,
        price: Long?,
        hasVat: Boolean?,
        lowThreshold: Int?,
    ): ItemFact

    fun createSupplier(
        accommodationId: String,
        name: String,
        phone: String?,
        email: String?,
        taxCode: String?,
        address: String?,
        note: String?,
    ): SupplierFact

    fun updateSupplier(
        accommodationId: String,
        id: String,
        name: String?,
        phone: String?,
        email: String?,
        taxCode: String?,
        address: String?,
        note: String?,
    ): SupplierFact
}

/** One row's work, undone as a whole when it fails, so the failure of one row never spoils the others. */
interface RowIsolation {
    fun <T> attempt(block: () -> T): T
}

interface ImportUnitOfWork {
    /** Runs [block] in one transaction that is always rolled back: nothing it does is kept. */
    fun <T> dryRun(block: (RowIsolation) -> T): T

    /** Runs [block] in one transaction that is committed only when [keep] accepts its result. */
    fun <T> commitIf(
        keep: (T) -> Boolean,
        block: (RowIsolation) -> T,
    ): T
}
