package com.diid.stayflow.dataimport.application.service

import com.diid.stayflow.dataimport.application.port.outbound.ImportCatalog
import com.diid.stayflow.dataimport.application.port.outbound.ImportInventory
import com.diid.stayflow.dataimport.application.port.outbound.ImportRates
import com.diid.stayflow.dataimport.application.port.outbound.RowIsolation
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.exception.DataImportFailureKind
import com.diid.stayflow.dataimport.domain.model.CatalogFacts
import com.diid.stayflow.dataimport.domain.model.FloorRecord
import com.diid.stayflow.dataimport.domain.model.ImportColumn
import com.diid.stayflow.dataimport.domain.model.ImportRecord
import com.diid.stayflow.dataimport.domain.model.ImportRow
import com.diid.stayflow.dataimport.domain.model.ImportSheet
import com.diid.stayflow.dataimport.domain.model.ItemRecord
import com.diid.stayflow.dataimport.domain.model.OwnerFields
import com.diid.stayflow.dataimport.domain.model.RateFact
import com.diid.stayflow.dataimport.domain.model.RoomRecord
import com.diid.stayflow.dataimport.domain.model.RoomTypeRecord
import com.diid.stayflow.dataimport.domain.model.RowOutcome
import com.diid.stayflow.dataimport.domain.model.RowReason
import com.diid.stayflow.dataimport.domain.model.RowRejected
import com.diid.stayflow.dataimport.domain.model.RowReport
import com.diid.stayflow.dataimport.domain.model.SupplierRecord
import com.diid.stayflow.dataimport.domain.model.Text
import com.diid.stayflow.dataimport.domain.service.RowParser

/**
 * Carries the rows of a file to the owning contexts, one by one and in the order later sheets need (floors and room
 * types before rooms), through the same use cases a person using the screens would run. A row the owning context
 * refuses is undone on its own and reported with the reason; any other failure stops everything.
 */
class ImportRunner(
    private val catalog: ImportCatalog,
    private val rates: ImportRates,
    private val inventory: ImportInventory,
) {
    /**
     * What the hotel has in the [sheets] that will be read or written, and nothing else: a catalog the actor may not
     * import is never read, so its records cannot leak and its permission is never asked.
     */
    fun load(
        accommodationId: String,
        sheets: Collection<ImportSheet>,
    ): ImportBook =
        ImportBook(
            if (sheets.any { it in PROPERTY_SHEETS }) catalog.load(accommodationId) else CatalogFacts.NONE,
            if (ImportSheet.ROOM_TYPES in sheets) rates.load(accommodationId) else emptyMap(),
            if (ImportSheet.ITEMS in sheets) inventory.items(accommodationId) else emptyList(),
            if (ImportSheet.SUPPLIERS in sheets) inventory.suppliers(accommodationId) else emptyList(),
        )

    fun run(
        accommodationId: String,
        book: ImportBook,
        rows: List<ImportRow>,
        isolation: RowIsolation,
    ): List<RowReport> = Run(accommodationId, book, isolation).execute(rows)

    private inner class Run(
        private val accommodationId: String,
        private val book: ImportBook,
        private val isolation: RowIsolation,
    ) {
        private val seen = mutableMapOf<Pair<ImportSheet, String>, Int>()

        fun execute(rows: List<ImportRow>): List<RowReport> =
            rows.sortedWith(compareBy({ it.sheet.ordinal }, { it.number })).map { report(it) }

        private fun report(row: ImportRow): RowReport =
            try {
                val record = RowParser.parse(row)
                rejectRepeat(record)
                RowReport(row, isolation.attempt { handle(record) })
            } catch (rejected: RowRejected) {
                RowReport(row, RowOutcome.ERROR, rejected.reason)
            } catch (failure: DataImportFailure) {
                if (!failure.isRowLevel) throw failure
                RowReport(row, RowOutcome.ERROR, reasonOf(row.sheet, failure))
            }

        private fun reasonOf(
            sheet: ImportSheet,
            failure: DataImportFailure,
        ) = RowReason(
            failure.code,
            OwnerFields.columnOf(sheet, failure.params["field"] as? String),
            failure.params - "field",
        )

        /** A record named twice in one file is refused the second time: it cannot be said which line is meant. */
        private fun rejectRepeat(record: ImportRecord) {
            val key = Text.key(identity(record))
            val first = seen.putIfAbsent(record.sheet to key, record.number)
            if (first != null) reject("DATA_IMPORT_DUPLICATE_IN_FILE", null, mapOf("firstRow" to first))
        }

        private fun identity(record: ImportRecord): String =
            when (record) {
                is FloorRecord -> record.code
                is RoomTypeRecord -> record.code
                is RoomRecord -> record.code
                is ItemRecord -> record.code?.let { "code:$it" } ?: "name:${record.name}"
                is SupplierRecord -> record.code?.let { "code:$it" } ?: "name:${record.name}"
            }

        private fun handle(record: ImportRecord): RowOutcome =
            when (record) {
                is FloorRecord -> floor(record)
                is RoomTypeRecord -> roomType(record)
                is RoomRecord -> room(record)
                is ItemRecord -> item(record)
                is SupplierRecord -> supplier(record)
            }

        private fun floor(record: FloorRecord): RowOutcome {
            val existing = book.floorByCode(record.code)
            if (existing == null) {
                book.put(catalog.saveFloor(accommodationId, null, record.code, record.name, record.order ?: book.nextFloorOrder()))
                return RowOutcome.ADD
            }
            requireActive(existing.active)
            val order = record.order ?: existing.order
            if (record.name == existing.name && order == existing.order) return RowOutcome.UNCHANGED
            book.put(catalog.saveFloor(accommodationId, existing.id, existing.code, record.name, order))
            return RowOutcome.CHANGE
        }

        private fun roomType(record: RoomTypeRecord): RowOutcome {
            val existing = book.roomTypeByCode(record.code)
            if (existing == null) {
                val rate = requireRate(record)
                val standardAdult = record.standardAdult ?: DEFAULT_STANDARD_ADULT
                val standardChildren = record.standardChildren ?: 0
                val saved =
                    catalog.saveRoomType(
                        accommodationId,
                        null,
                        record.code,
                        record.name,
                        standardAdult,
                        standardChildren,
                        record.maxAdult ?: standardAdult,
                        record.maxChildren ?: standardChildren,
                    )
                rates.save(accommodationId, saved.id, rate)
                book.put(saved.copy(rate = rate))
                return RowOutcome.ADD
            }
            requireActive(existing.active)
            val standardAdult = record.standardAdult ?: existing.standardAdult
            val standardChildren = record.standardChildren ?: existing.standardChildren
            val maxAdult = record.maxAdult ?: existing.maxAdult
            val maxChildren = record.maxChildren ?: existing.maxChildren
            val rate = if (record.hasAnyPrice) requireRate(record) else null
            val roomChanged =
                record.name != existing.name || standardAdult != existing.standardAdult || standardChildren != existing.standardChildren ||
                    maxAdult != existing.maxAdult || maxChildren != existing.maxChildren
            val rateChanged = rate != null && rate != existing.rate
            if (!roomChanged && !rateChanged) return RowOutcome.UNCHANGED
            var current = existing
            if (roomChanged) {
                current =
                    catalog
                        .saveRoomType(
                            accommodationId,
                            existing.id,
                            existing.code,
                            record.name,
                            standardAdult,
                            standardChildren,
                            maxAdult,
                            maxChildren,
                        ).copy(rate = existing.rate)
            }
            if (rateChanged && rate != null) {
                rates.save(accommodationId, existing.id, rate)
                current = current.copy(rate = rate)
            }
            book.put(current)
            return RowOutcome.CHANGE
        }

        /** The four prices together, or the first one missing named; a room type cannot be booked without all four. */
        private fun requireRate(record: RoomTypeRecord): RateFact =
            RateFact(
                record.priceDay ?: reject("DATA_IMPORT_REQUIRED_VALUE", ImportColumn.PRICE_DAY),
                record.priceFirstHour ?: reject("DATA_IMPORT_REQUIRED_VALUE", ImportColumn.PRICE_FIRST_HOUR),
                record.priceExtraHour ?: reject("DATA_IMPORT_REQUIRED_VALUE", ImportColumn.PRICE_EXTRA_HOUR),
                record.priceOvernight ?: reject("DATA_IMPORT_REQUIRED_VALUE", ImportColumn.PRICE_OVERNIGHT),
            )

        private fun room(record: RoomRecord): RowOutcome {
            val type =
                record.roomType?.let {
                    book.roomTypeByReference(it)
                        ?: reject("DATA_IMPORT_REFERENCE_MISSING", ImportColumn.ROOM_ROOM_TYPE, mapOf("value" to it))
                }
            val floor =
                record.floor?.let {
                    book.floorByReference(it) ?: reject("DATA_IMPORT_REFERENCE_MISSING", ImportColumn.ROOM_FLOOR, mapOf("value" to it))
                }
            val existing = book.roomByCode(record.code)
            if (existing == null) {
                val status =
                    book.readyRoomStatusId
                        ?: throw DataImportFailure(
                            "DATA_IMPORT_NO_READY_STATUS",
                            DataImportFailureKind.CONFLICT,
                            "The accommodation has no ready room status for a new room",
                        )
                book.put(
                    catalog.saveRoom(
                        accommodationId,
                        null,
                        record.code,
                        record.name,
                        (type ?: reject("DATA_IMPORT_REQUIRED_VALUE", ImportColumn.ROOM_ROOM_TYPE)).id,
                        (floor ?: reject("DATA_IMPORT_REQUIRED_VALUE", ImportColumn.ROOM_FLOOR)).id,
                        status,
                    ),
                )
                return RowOutcome.ADD
            }
            requireActive(existing.active)
            val name = record.name ?: existing.name
            val typeId = type?.id ?: existing.roomTypeId
            val floorId = floor?.id ?: existing.floorId
            if (name == existing.name && typeId == existing.roomTypeId && floorId == existing.floorId) return RowOutcome.UNCHANGED
            book.put(catalog.saveRoom(accommodationId, existing.id, existing.code, name, typeId, floorId, existing.roomStatusId))
            return RowOutcome.CHANGE
        }

        private fun item(record: ItemRecord): RowOutcome {
            val existing = findItem(record)
            if (existing == null) {
                book.put(
                    inventory.createItem(
                        accommodationId,
                        record.name,
                        record.type ?: reject("DATA_IMPORT_REQUIRED_VALUE", ImportColumn.ITEM_TYPE),
                        record.group ?: reject("DATA_IMPORT_REQUIRED_VALUE", ImportColumn.ITEM_GROUP),
                        record.unit,
                        record.price ?: reject("DATA_IMPORT_REQUIRED_VALUE", ImportColumn.ITEM_PRICE),
                        record.hasVat,
                        record.lowThreshold,
                    ),
                )
                return RowOutcome.ADD
            }
            requireActive(existing.active)
            if (record.type != null && record.type != existing.type) reject("DATA_IMPORT_ITEM_TYPE_LOCKED", ImportColumn.ITEM_TYPE)
            val name = record.name.takeIf { it != existing.name }
            val group = record.group?.takeIf { it != existing.group }
            val unit = record.unit?.takeIf { it != existing.unit }
            val price = record.price?.takeIf { it != existing.price }
            val hasVat = record.hasVat?.takeIf { it != existing.hasVat }
            val threshold = record.lowThreshold?.takeIf { it != existing.lowThreshold }
            if (listOf(name, group, unit, price, hasVat, threshold).all { it == null }) return RowOutcome.UNCHANGED
            book.put(inventory.updateItem(accommodationId, existing.id, name, group, unit, price, hasVat, threshold))
            return RowOutcome.CHANGE
        }

        private fun findItem(record: ItemRecord) =
            if (record.code != null) {
                book.itemByCode(record.code) ?: reject("DATA_IMPORT_CODE_NOT_FOUND", ImportColumn.ITEM_CODE)
            } else {
                book.itemsByName(record.name).let { named ->
                    if (named.size > 1) reject("DATA_IMPORT_NAME_AMBIGUOUS", ImportColumn.ITEM_NAME)
                    named.singleOrNull()
                }
            }

        private fun supplier(record: SupplierRecord): RowOutcome {
            val existing = findSupplier(record)
            if (existing == null) {
                book.put(
                    inventory.createSupplier(
                        accommodationId,
                        record.name,
                        record.phone,
                        record.email,
                        record.taxCode,
                        record.address,
                        record.note,
                    ),
                )
                return RowOutcome.ADD
            }
            requireActive(existing.active)
            val name = record.name.takeIf { it != existing.name }
            val phone = record.phone?.takeIf { it != existing.phone }
            val email = record.email?.takeIf { it != existing.email }
            val taxCode = record.taxCode?.takeIf { it != existing.taxCode }
            val address = record.address?.takeIf { it != existing.address }
            val note = record.note?.takeIf { it != existing.note }
            if (listOf(name, phone, email, taxCode, address, note).all { it == null }) return RowOutcome.UNCHANGED
            book.put(inventory.updateSupplier(accommodationId, existing.id, name, phone, email, taxCode, address, note))
            return RowOutcome.CHANGE
        }

        private fun findSupplier(record: SupplierRecord) =
            if (record.code != null) {
                book.supplierByCode(record.code) ?: reject("DATA_IMPORT_CODE_NOT_FOUND", ImportColumn.SUPPLIER_CODE)
            } else {
                book.suppliersByName(record.name).let { named ->
                    if (named.size > 1) reject("DATA_IMPORT_NAME_AMBIGUOUS", ImportColumn.SUPPLIER_NAME)
                    named.singleOrNull()
                }
            }

        private fun requireActive(active: Boolean) {
            if (!active) reject("DATA_IMPORT_RECORD_INACTIVE", null)
        }

        private fun reject(
            code: String,
            column: ImportColumn?,
            params: Map<String, Any> = emptyMap(),
        ): Nothing = throw RowRejected(RowReason(code, column, params))
    }

    private companion object {
        /** The sheets Property owns: they are read together and rooms refer to the other two. */
        val PROPERTY_SHEETS = setOf(ImportSheet.FLOORS, ImportSheet.ROOM_TYPES, ImportSheet.ROOMS)

        /** What the console proposes for a new room type's standard adults. */
        const val DEFAULT_STANDARD_ADULT = 2
    }
}
