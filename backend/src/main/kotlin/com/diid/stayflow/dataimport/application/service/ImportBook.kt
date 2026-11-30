package com.diid.stayflow.dataimport.application.service

import com.diid.stayflow.dataimport.domain.model.CatalogFacts
import com.diid.stayflow.dataimport.domain.model.FloorFact
import com.diid.stayflow.dataimport.domain.model.ItemFact
import com.diid.stayflow.dataimport.domain.model.RateFact
import com.diid.stayflow.dataimport.domain.model.RoomFact
import com.diid.stayflow.dataimport.domain.model.RoomTypeFact
import com.diid.stayflow.dataimport.domain.model.SupplierFact
import com.diid.stayflow.dataimport.domain.model.Text

/** What the hotel has while an import runs: the stored records, kept up to date with every row that is saved. */
class ImportBook(
    facts: CatalogFacts,
    rates: Map<String, RateFact>,
    items: List<ItemFact>,
    suppliers: List<SupplierFact>,
) {
    val readyRoomStatusId: String? = facts.readyRoomStatusId
    private val floors = facts.floors.associateByTo(linkedMapOf()) { it.id }
    private val roomTypes =
        facts.roomTypes
            .associateByTo(linkedMapOf()) { it.id }
            .mapValuesTo(linkedMapOf()) { (id, type) -> type.copy(rate = rates[id]) }
    private val rooms = facts.rooms.associateByTo(linkedMapOf()) { it.id }
    private val items = items.associateByTo(linkedMapOf()) { it.id }
    private val suppliers = suppliers.associateByTo(linkedMapOf()) { it.id }

    fun floors(): List<FloorFact> = floors.values.toList()

    fun roomTypes(): List<RoomTypeFact> = roomTypes.values.toList()

    fun rooms(): List<RoomFact> = rooms.values.toList()

    fun items(): List<ItemFact> = items.values.toList()

    fun suppliers(): List<SupplierFact> = suppliers.values.toList()

    fun floorByCode(code: String) = floors.values.firstOrNull { Text.same(it.code, code) }

    fun roomTypeByCode(code: String) = roomTypes.values.firstOrNull { Text.same(it.code, code) }

    fun roomByCode(code: String) = rooms.values.firstOrNull { Text.same(it.code, code) }

    /** A floor named by its code or else by its name, when that names exactly one. */
    fun floorByReference(reference: String): FloorFact? = reference(floors.values, reference, FloorFact::code, FloorFact::name)

    fun roomTypeByReference(reference: String): RoomTypeFact? =
        reference(roomTypes.values, reference, RoomTypeFact::code, RoomTypeFact::name)

    fun itemByCode(code: String) = items.values.firstOrNull { Text.same(it.code, code) }

    /** Every item whose name is [name]; more than one makes a name alone unable to say which is meant. */
    fun itemsByName(name: String) = items.values.filter { Text.same(it.name, name) }

    fun supplierByCode(code: String) = suppliers.values.firstOrNull { Text.same(it.code, code) }

    fun suppliersByName(name: String) = suppliers.values.filter { Text.same(it.name, name) }

    /** The order the console proposes for a new floor: one past the highest. */
    fun nextFloorOrder(): Int = floors.values.fold(0) { highest, floor -> maxOf(highest, floor.order) } + 1

    fun put(floor: FloorFact) {
        floors[floor.id] = floor
    }

    fun put(type: RoomTypeFact) {
        roomTypes[type.id] = type
    }

    fun put(room: RoomFact) {
        rooms[room.id] = room
    }

    fun put(item: ItemFact) {
        items[item.id] = item
    }

    fun put(supplier: SupplierFact) {
        suppliers[supplier.id] = supplier
    }

    private fun <T> reference(
        records: Collection<T>,
        reference: String,
        code: (T) -> String,
        name: (T) -> String,
    ): T? =
        records.firstOrNull { Text.same(code(it), reference) }
            ?: records.filter { Text.same(name(it), reference) }.singleOrNull()
}
