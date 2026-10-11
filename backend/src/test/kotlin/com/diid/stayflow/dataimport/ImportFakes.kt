package com.diid.stayflow.dataimport

import com.diid.stayflow.dataimport.application.port.outbound.ImportAccommodations
import com.diid.stayflow.dataimport.application.port.outbound.ImportActor
import com.diid.stayflow.dataimport.application.port.outbound.ImportAuthorization
import com.diid.stayflow.dataimport.application.port.outbound.ImportCatalog
import com.diid.stayflow.dataimport.application.port.outbound.ImportIdentity
import com.diid.stayflow.dataimport.application.port.outbound.ImportInventory
import com.diid.stayflow.dataimport.application.port.outbound.ImportRates
import com.diid.stayflow.dataimport.application.port.outbound.ImportUnitOfWork
import com.diid.stayflow.dataimport.application.port.outbound.RowIsolation
import com.diid.stayflow.dataimport.application.service.ImportPermission
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.exception.DataImportFailureKind
import com.diid.stayflow.dataimport.domain.model.CatalogFacts
import com.diid.stayflow.dataimport.domain.model.FloorFact
import com.diid.stayflow.dataimport.domain.model.ImportSheet
import com.diid.stayflow.dataimport.domain.model.ItemFact
import com.diid.stayflow.dataimport.domain.model.RateFact
import com.diid.stayflow.dataimport.domain.model.RoomFact
import com.diid.stayflow.dataimport.domain.model.RoomTypeFact
import com.diid.stayflow.dataimport.domain.model.SupplierFact

/** An in-memory hotel that refuses what the owning contexts refuse, so the import's own rules can be tested alone. */
class FakeHotel :
    ImportCatalog,
    ImportInventory {
    val floors = linkedMapOf<String, FloorFact>()
    val roomTypes = linkedMapOf<String, RoomTypeFact>()
    val rooms = linkedMapOf<String, RoomFact>()
    val rates = linkedMapOf<String, RateFact>()
    val items = linkedMapOf<String, ItemFact>()
    val suppliers = linkedMapOf<String, SupplierFact>()
    var readyStatus: String? = "ready"

    /** Which parts of the hotel were read, so a catalog the actor may not import can be shown never to be read. */
    val reads = mutableListOf<String>()
    private var counter = 0

    private fun id(prefix: String) = "$prefix-${++counter}"

    /** Takes what the hotel holds now and returns the way back to it, as a rolled-back transaction would. */
    fun snapshot(): () -> Unit {
        val undo = listOf(undoOf(floors), undoOf(roomTypes), undoOf(rooms), undoOf(rates), undoOf(items), undoOf(suppliers))
        val keptCounter = counter
        return {
            undo.forEach { it() }
            counter = keptCounter
        }
    }

    private fun <T> undoOf(live: MutableMap<String, T>): () -> Unit {
        val copy = LinkedHashMap(live)
        return {
            live.clear()
            live.putAll(copy)
        }
    }

    private fun refuse(
        code: String,
        field: String,
    ): Nothing = throw DataImportFailure(code, DataImportFailureKind.INVALID_INPUT, code, mapOf("field" to field))

    override fun load(accommodationId: String): CatalogFacts {
        reads += "property"
        return CatalogFacts(floors.values.toList(), roomTypes.values.toList(), rooms.values.toList(), readyStatus)
    }

    override fun saveFloor(
        accommodationId: String,
        existingId: String?,
        code: String,
        name: String,
        order: Int,
    ): FloorFact {
        if (floors.values.any { it.id != existingId && it.code == code }) refuse("PROPERTY_FLOOR_CODE_TAKEN", "code")
        val fact = FloorFact(existingId ?: id("floor"), code, name, order, true)
        floors[fact.id] = fact
        return fact
    }

    override fun saveRoomType(
        accommodationId: String,
        existingId: String?,
        code: String,
        name: String,
        standardAdult: Int,
        standardChildren: Int,
        maxAdult: Int,
        maxChildren: Int,
    ): RoomTypeFact {
        if (maxAdult < standardAdult) refuse("PROPERTY_INVALID_CAPACITY", "maxAdult")
        val fact = RoomTypeFact(existingId ?: id("type"), code, name, standardAdult, standardChildren, maxAdult, maxChildren, true)
        roomTypes[fact.id] = fact
        return fact
    }

    override fun saveRoom(
        accommodationId: String,
        existingId: String?,
        code: String,
        name: String?,
        roomTypeId: String,
        floorId: String,
        roomStatusId: String,
    ): RoomFact {
        if (rooms.values.any { it.id != existingId && it.code == code }) refuse("PROPERTY_ROOM_CODE_TAKEN", "code")
        val fact = RoomFact(existingId ?: id("room"), code, name, roomTypeId, floorId, roomStatusId, true)
        rooms[fact.id] = fact
        return fact
    }

    fun saveRate(
        roomTypeId: String,
        rate: RateFact,
    ) {
        rates[roomTypeId] = rate
    }

    override fun items(accommodationId: String): List<ItemFact> {
        reads += "items"
        return items.values.toList()
    }

    override fun suppliers(accommodationId: String): List<SupplierFact> {
        reads += "suppliers"
        return suppliers.values.toList()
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
    ): ItemFact {
        val resolved = unit ?: if (type == "SERVICE") "lần" else refuse("INVENTORY_INVALID_ITEM", "unit")
        val fact = ItemFact(id("item"), "MH${items.size + 1}", name, type, group, resolved, price, hasVat ?: true, lowThreshold ?: 0, true)
        items[fact.id] = fact
        return fact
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
    ): ItemFact {
        val old = items.getValue(id)
        val fact =
            old.copy(
                name = name ?: old.name,
                group = group ?: old.group,
                unit = unit ?: old.unit,
                price = price ?: old.price,
                hasVat = hasVat ?: old.hasVat,
                lowThreshold = lowThreshold ?: old.lowThreshold,
            )
        items[id] = fact
        return fact
    }

    override fun createSupplier(
        accommodationId: String,
        name: String,
        phone: String?,
        email: String?,
        taxCode: String?,
        address: String?,
        note: String?,
    ): SupplierFact {
        val fact = SupplierFact(id("supplier"), "NCC${suppliers.size + 1}", name, phone, email, taxCode, address, note, true)
        suppliers[fact.id] = fact
        return fact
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
    ): SupplierFact {
        val old = suppliers.getValue(id)
        val fact =
            old.copy(
                name = name ?: old.name,
                phone = phone ?: old.phone,
                email = email ?: old.email,
                taxCode = taxCode ?: old.taxCode,
                address = address ?: old.address,
                note = note ?: old.note,
            )
        suppliers[id] = fact
        return fact
    }
}

/** Rates are loaded as a map while the catalog loads facts, so they are a separate port over the same hotel. */
class FakeRates(
    private val hotel: FakeHotel,
) : ImportRates {
    override fun load(accommodationId: String): Map<String, RateFact> {
        hotel.reads += "rates"
        return hotel.rates.toMap()
    }

    override fun save(
        accommodationId: String,
        roomTypeId: String,
        rate: RateFact,
    ) = hotel.saveRate(roomTypeId, rate)
}

/**
 * A unit of work over plain memory: it counts commits and rollbacks. It undoes nothing unless it is given the [hotel]
 * to put back, in which case a rolled-back run leaves the hotel as it found it.
 */
class PassThroughWork(
    private val hotel: FakeHotel? = null,
) : ImportUnitOfWork {
    var commits = 0
    var rollbacks = 0

    private val isolation =
        object : RowIsolation {
            override fun <T> attempt(block: () -> T): T = block()
        }

    override fun <T> dryRun(block: (RowIsolation) -> T): T {
        val back = hotel?.snapshot()
        return block(isolation).also {
            rollbacks++
            back?.invoke()
        }
    }

    override fun <T> commitIf(
        keep: (T) -> Boolean,
        block: (RowIsolation) -> T,
    ): T {
        val back = hotel?.snapshot()
        return block(isolation).also {
            if (keep(it)) {
                commits++
            } else {
                rollbacks++
                back?.invoke()
            }
        }
    }
}

/**
 * Who asks and what they hold: every permission is held except those in [denied], which are refused with [deniedKind]
 * and [deniedCode], as the authorization context refuses them.
 */
class StubAccess(
    private val native: Boolean = true,
    private val denied: Collection<String> = emptyList(),
    private val deniedKind: DataImportFailureKind = DataImportFailureKind.FORBIDDEN,
    private val deniedCode: String = "DATA_IMPORT_FORBIDDEN",
) {
    val asked = mutableListOf<String>()
    var accommodationsRead = 0
        private set
    val identity = ImportIdentity { ImportActor("OWNER", "owner", null) }
    val authorization =
        object : ImportAuthorization {
            override fun require(
                actor: ImportActor,
                accommodationId: String,
                permission: String,
            ) {
                asked += permission
                if (permission in denied) throw DataImportFailure(deniedCode, deniedKind, "no")
            }
        }
    val accommodations =
        ImportAccommodations {
            accommodationsRead++
            native
        }

    companion object {
        /** An actor who holds exactly the permissions of [sheets]. */
        fun holding(vararg sheets: ImportSheet) = StubAccess(denied = ImportPermission.all - sheets.flatMap(ImportPermission::of).toSet())
    }
}
