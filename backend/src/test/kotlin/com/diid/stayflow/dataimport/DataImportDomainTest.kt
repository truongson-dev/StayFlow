package com.diid.stayflow.dataimport

import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.model.FloorRecord
import com.diid.stayflow.dataimport.domain.model.ImportColumn
import com.diid.stayflow.dataimport.domain.model.ImportRow
import com.diid.stayflow.dataimport.domain.model.ImportSheet
import com.diid.stayflow.dataimport.domain.model.ItemRecord
import com.diid.stayflow.dataimport.domain.model.RoomTypeRecord
import com.diid.stayflow.dataimport.domain.model.RowOutcome
import com.diid.stayflow.dataimport.domain.model.RowReason
import com.diid.stayflow.dataimport.domain.model.RowRejected
import com.diid.stayflow.dataimport.domain.model.RowReport
import com.diid.stayflow.dataimport.domain.model.SheetContent
import com.diid.stayflow.dataimport.domain.model.SheetMapping
import com.diid.stayflow.dataimport.domain.model.SheetRow
import com.diid.stayflow.dataimport.domain.model.SkippedSheet
import com.diid.stayflow.dataimport.domain.model.Text
import com.diid.stayflow.dataimport.domain.model.WorkbookContent
import com.diid.stayflow.dataimport.domain.service.GapMarker
import com.diid.stayflow.dataimport.domain.service.RowParser
import com.diid.stayflow.dataimport.domain.service.WorkbookInterpreter
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class DataImportDomainTest {
    private val everything = ImportSheet.entries

    private fun row(
        sheet: ImportSheet,
        vararg cells: Pair<ImportColumn, String>,
    ) = ImportRow(sheet, 2, cells.toMap())

    private fun rejection(block: () -> Unit) = assertThrows(RowRejected::class.java, block).reason

    @Test fun `text keys ignore case accents and spacing so a name written another way still matches`() {
        assertEquals(Text.key("  Hạng  Phòng "), Text.key("hang phong"))
        assertEquals("dich vu", Text.key("Dịch vụ"))
        assertEquals(Text.header("Tên tầng *"), Text.header("TEN TANG"))
    }

    @Test fun `money and counts are read with the separators people type`() {
        val prices =
            listOf("1500000", "1.500.000", "1,500,000", "1.500.000,00", "1,500,000.00", "1500000.0", "1.500.000 VND", "1500000đ")
        prices.forEach {
            val item =
                RowParser.parse(
                    row(ImportSheet.ITEMS, ImportColumn.ITEM_NAME to "Nước", ImportColumn.ITEM_PRICE to it),
                ) as ItemRecord
            assertEquals(1_500_000L, item.price, it)
        }
    }

    @Test fun `a number that is not whole or not a number is refused with its column`() {
        listOf("12.5", "abc", "-3", "1e5").forEach {
            val reason =
                rejection { RowParser.parse(row(ImportSheet.ITEMS, ImportColumn.ITEM_NAME to "Nước", ImportColumn.ITEM_PRICE to it)) }
            assertEquals("DATA_IMPORT_INVALID_NUMBER", reason.code, it)
            assertEquals(ImportColumn.ITEM_PRICE, reason.column)
        }
    }

    @Test fun `item type group and vat are read from the words the console shows`() {
        val item =
            RowParser.parse(
                row(
                    ImportSheet.ITEMS,
                    ImportColumn.ITEM_NAME to "Giặt ủi",
                    ImportColumn.ITEM_TYPE to "dịch vụ",
                    ImportColumn.ITEM_GROUP to "Giặt ủi",
                    ImportColumn.ITEM_VAT to "Không",
                ),
            ) as ItemRecord
        assertEquals("SERVICE", item.type)
        assertEquals("LAUNDRY", item.group)
        assertEquals(false, item.hasVat)
        assertNull(item.unit)
        assertEquals(
            "DATA_IMPORT_INVALID_CHOICE",
            rejection { RowParser.parse(row(ImportSheet.ITEMS, ImportColumn.ITEM_NAME to "x", ImportColumn.ITEM_TYPE to "Vật tư")) }.code,
        )
    }

    @Test fun `a required cell that is blank is refused with its column`() {
        val reason = rejection { RowParser.parse(row(ImportSheet.FLOORS, ImportColumn.FLOOR_CODE to "T1")) }
        assertEquals("DATA_IMPORT_REQUIRED_VALUE", reason.code)
        assertEquals(ImportColumn.FLOOR_NAME, reason.column)
    }

    @Test fun `a cell over the length limit is refused`() {
        val reason =
            rejection {
                RowParser.parse(
                    row(
                        ImportSheet.FLOORS,
                        ImportColumn.FLOOR_CODE to "T".repeat(501),
                        ImportColumn.FLOOR_NAME to "x",
                    ),
                )
            }
        assertEquals("DATA_IMPORT_VALUE_TOO_LONG", reason.code)
    }

    @Test fun `room type prices tell whether any or all are given`() {
        val record =
            RowParser.parse(
                row(
                    ImportSheet.ROOM_TYPES,
                    ImportColumn.ROOM_TYPE_CODE to "DLX",
                    ImportColumn.ROOM_TYPE_NAME to "Deluxe",
                    ImportColumn.PRICE_DAY to "500000",
                ),
            ) as RoomTypeRecord
        assertTrue(record.hasAnyPrice)
        assertTrue(!record.hasAllPrices)
        assertEquals(
            FloorRecord::class,
            RowParser.parse(
                row(
                    ImportSheet.FLOORS,
                    ImportColumn.FLOOR_CODE to "T1",
                    ImportColumn.FLOOR_NAME to "Tầng 1",
                ),
            )::class,
        )
    }

    private fun sheet(
        name: String,
        header: List<String>,
        vararg rows: List<String>,
    ) = SheetContent(name, header, rows.mapIndexed { index, cells -> SheetRow(index + 2, cells) })

    @Test fun `a template file is read by sheet title and header whatever the order of columns`() {
        val content =
            WorkbookContent(
                listOf(
                    sheet("Hướng dẫn", listOf("Hướng dẫn nhập dữ liệu"), listOf("1. ...")),
                    sheet("Tầng", listOf("Tên tầng *", "Mã tầng *"), listOf("Tầng 1", "T1"), listOf("", "")),
                    sheet("Ghi chú riêng", listOf("a"), listOf("b")),
                ),
            )
        val interpretation = WorkbookInterpreter.interpret(content, WorkbookInterpreter.mapTemplate(content, everything), everything)
        assertEquals(1, interpretation.rows.size)
        assertEquals(mapOf(ImportColumn.FLOOR_NAME to "Tầng 1", ImportColumn.FLOOR_CODE to "T1"), interpretation.rows.single().cells)
        assertEquals(2, interpretation.rows.single().number)
        assertEquals(listOf("Ghi chú riêng"), interpretation.skipped.map { it.name })
    }

    @Test fun `a template that lost a required column is refused whole`() {
        val content = WorkbookContent(listOf(sheet("Tầng", listOf("Mã tầng"), listOf("T1"))))
        val failure = assertThrows(DataImportFailure::class.java) { WorkbookInterpreter.mapTemplate(content, everything) }
        assertEquals("DATA_IMPORT_TEMPLATE_COLUMN_MISSING", failure.code)
        assertEquals("Tên tầng", failure.params["column"])
    }

    @Test fun `a file with no rows or too many rows is refused`() {
        val empty = WorkbookContent(listOf(sheet("Tầng", listOf("Mã tầng", "Tên tầng"))))
        assertEquals(
            "DATA_IMPORT_NO_DATA",
            assertThrows(DataImportFailure::class.java) {
                WorkbookInterpreter.interpret(empty, WorkbookInterpreter.mapTemplate(empty, everything), everything)
            }.code,
        )
        val overflow = WorkbookContent(listOf(SheetContent("Tầng", listOf("Mã tầng", "Tên tầng"), emptyList(), overflow = true)))
        assertEquals(
            "DATA_IMPORT_TOO_MANY_ROWS",
            assertThrows(
                DataImportFailure::class.java,
            ) { WorkbookInterpreter.interpret(overflow, WorkbookInterpreter.mapTemplate(overflow, everything), everything) }.code,
        )
    }

    @Test fun `a mapped foreign sheet keeps the first non blank cell when two columns feed one`() {
        val content = WorkbookContent(listOf(sheet("Sheet1", listOf("A", "B", "C"), listOf("", "Hà Nội", "x"))))
        val mapping =
            SheetMapping(
                0,
                ImportSheet.FLOORS,
                mapOf(
                    0 to ImportColumn.FLOOR_CODE,
                    1 to ImportColumn.FLOOR_NAME,
                    2 to ImportColumn.FLOOR_NAME,
                ),
            )
        val row = WorkbookInterpreter.interpret(content, listOf(mapping), everything).rows.single()
        assertEquals("Hà Nội", row.cells[ImportColumn.FLOOR_NAME])
        assertNull(row.cells[ImportColumn.FLOOR_CODE])
    }

    @Test fun `a sheet the understanding mapped without a required column is skipped not guessed but its rows are kept apart`() {
        val content = WorkbookContent(listOf(sheet("Sheet1", listOf("A"), listOf("x"))))
        val mapping = SheetMapping(0, ImportSheet.FLOORS, mapOf(0 to ImportColumn.FLOOR_CODE))
        val interpretation = WorkbookInterpreter.interpret(content, listOf(mapping), everything)
        assertEquals(emptyList<ImportRow>(), interpretation.rows)
        assertEquals(listOf(SkippedSheet("Sheet1", "DATA_IMPORT_SHEET_COLUMNS_MISSING")), interpretation.skipped)
        assertEquals(mapOf(ImportColumn.FLOOR_CODE to "x"), interpretation.held.single().cells)
    }

    @Test fun `a file whose sheets hold no row at all has nothing to import or to give back`() {
        val content = WorkbookContent(listOf(sheet("Sheet1", listOf("A"))))
        val mapping = SheetMapping(0, ImportSheet.FLOORS, mapOf(0 to ImportColumn.FLOOR_CODE))
        val failure = assertThrows(DataImportFailure::class.java) { WorkbookInterpreter.interpret(content, listOf(mapping), everything) }
        assertEquals("DATA_IMPORT_NO_DATA", failure.code)
    }

    @Test fun `a sheet the importer may not use is skipped with its rows unread, whatever it lost or holds`() {
        val content =
            WorkbookContent(
                listOf(
                    sheet("Tầng", listOf("Mã tầng *", "Tên tầng *"), listOf("T1", "Tầng 1")),
                    sheet("Mặt hàng", listOf("Tên mặt hàng *"), listOf("Nước suối")),
                    sheet("Nhà cung cấp", listOf("Số điện thoại"), listOf("0901")),
                    SheetContent("Phòng", listOf("Mã phòng"), emptyList(), overflow = true),
                ),
            )
        val allowed = listOf(ImportSheet.FLOORS)
        val interpretation = WorkbookInterpreter.interpret(content, WorkbookInterpreter.mapTemplate(content, allowed), allowed)
        assertEquals(listOf(ImportSheet.FLOORS), interpretation.rows.map { it.sheet })
        assertEquals(
            mapOf(
                "Mặt hàng" to "DATA_IMPORT_SHEET_NOT_ALLOWED",
                "Nhà cung cấp" to "DATA_IMPORT_SHEET_NOT_ALLOWED",
                "Phòng" to "DATA_IMPORT_SHEET_NOT_ALLOWED",
            ),
            interpretation.skipped.associate { it.name to it.code },
        )
    }

    @Test fun `a file from another system keeps its mapping but a refused catalog is still skipped`() {
        val content = WorkbookContent(listOf(sheet("Sheet1", listOf("A", "B"), listOf("Nước", "10000"))))
        val mapping = SheetMapping(0, ImportSheet.ITEMS, mapOf(0 to ImportColumn.ITEM_NAME, 1 to ImportColumn.ITEM_PRICE))
        val allowed = listOf(ImportSheet.FLOORS)
        val failure = assertThrows(DataImportFailure::class.java) { WorkbookInterpreter.interpret(content, listOf(mapping), allowed) }
        assertEquals("DATA_IMPORT_SHEET_NOT_ALLOWED", failure.code)
        assertEquals("Sheet1", failure.params["sheet"])
        val both = WorkbookContent(content.sheets + sheet("Sheet2", listOf("A", "B"), listOf("T1", "Tầng 1")))
        val floors = SheetMapping(1, ImportSheet.FLOORS, mapOf(0 to ImportColumn.FLOOR_CODE, 1 to ImportColumn.FLOOR_NAME))
        val interpretation = WorkbookInterpreter.interpret(both, listOf(mapping, floors), allowed)
        assertEquals(listOf(ImportSheet.FLOORS), interpretation.rows.map { it.sheet })
        assertEquals(listOf(SkippedSheet("Sheet1", "DATA_IMPORT_SHEET_NOT_ALLOWED")), interpretation.skipped)
    }

    private fun refused(
        row: ImportRow,
        code: String,
        column: ImportColumn?,
        params: Map<String, Any> = emptyMap(),
    ) = RowReport(row, RowOutcome.ERROR, RowReason(code, column, params))

    private fun accepted(row: ImportRow) = RowReport(row, RowOutcome.ADD)

    private val required = "DATA_IMPORT_REQUIRED_VALUE"
    private val missingReference = "DATA_IMPORT_REFERENCE_MISSING"

    @Test fun `a new room type missing a price shows every price still empty and none that is written`() {
        val type = row(ImportSheet.ROOM_TYPES, ImportColumn.ROOM_TYPE_CODE to "DLX", ImportColumn.PRICE_DAY to "500000")
        val toFill = GapMarker.cellsToFill(listOf(refused(type, required, ImportColumn.PRICE_FIRST_HOUR)))
        assertEquals(
            setOf(ImportColumn.PRICE_FIRST_HOUR, ImportColumn.PRICE_EXTRA_HOUR, ImportColumn.PRICE_OVERNIGHT, ImportColumn.ROOM_TYPE_NAME),
            toFill.getValue(type),
        )
    }

    @Test fun `a room missing its type shows the type and the floor it also needs, and the room code when that is empty`() {
        val room = row(ImportSheet.ROOMS, ImportColumn.ROOM_NAME to "Phòng đẹp")
        val toFill = GapMarker.cellsToFill(listOf(refused(room, required, ImportColumn.ROOM_ROOM_TYPE)))
        assertEquals(setOf(ImportColumn.ROOM_ROOM_TYPE, ImportColumn.ROOM_FLOOR, ImportColumn.ROOM_CODE), toFill.getValue(room))
    }

    @Test fun `an item that cannot be created shows its type group and price together`() {
        val item = row(ImportSheet.ITEMS, ImportColumn.ITEM_NAME to "Nước")
        val toFill = GapMarker.cellsToFill(listOf(refused(item, required, ImportColumn.ITEM_PRICE)))
        assertEquals(setOf(ImportColumn.ITEM_TYPE, ImportColumn.ITEM_GROUP, ImportColumn.ITEM_PRICE), toFill.getValue(item))
    }

    @Test fun `a value that was written but refused is marked as it is, empty or not`() {
        val item = row(ImportSheet.ITEMS, ImportColumn.ITEM_NAME to "Nước", ImportColumn.ITEM_PRICE to "abc")
        val toFill = GapMarker.cellsToFill(listOf(refused(item, "DATA_IMPORT_INVALID_NUMBER", ImportColumn.ITEM_PRICE)))
        assertEquals(setOf(ImportColumn.ITEM_PRICE), toFill.getValue(item))
    }

    @Test fun `a room is not at fault when its type or floor is written and the file defines it on a row that was refused`() {
        val type = row(ImportSheet.ROOM_TYPES, ImportColumn.ROOM_TYPE_CODE to "DLX", ImportColumn.ROOM_TYPE_NAME to "Deluxe")
        val floor = row(ImportSheet.FLOORS, ImportColumn.FLOOR_CODE to "T1", ImportColumn.FLOOR_NAME to "Tầng một")
        val byCode =
            row(
                ImportSheet.ROOMS,
                ImportColumn.ROOM_CODE to "101",
                ImportColumn.ROOM_ROOM_TYPE to "dlx",
                ImportColumn.ROOM_FLOOR to "T1",
            )
        val byName =
            row(
                ImportSheet.ROOMS,
                ImportColumn.ROOM_CODE to "102",
                ImportColumn.ROOM_ROOM_TYPE to "Deluxe",
                ImportColumn.ROOM_FLOOR to "Tầng Một",
            )
        val reports =
            listOf(
                refused(type, required, ImportColumn.PRICE_DAY),
                refused(floor, required, ImportColumn.FLOOR_ORDER),
                refused(byCode, missingReference, ImportColumn.ROOM_ROOM_TYPE, mapOf("value" to "dlx")),
                refused(byName, missingReference, ImportColumn.ROOM_ROOM_TYPE, mapOf("value" to "Deluxe")),
            )
        val toFill = GapMarker.cellsToFill(reports)
        assertEquals(setOf(type, floor), toFill.keys)
        val floors =
            GapMarker.cellsToFill(
                reports +
                    refused(byCode, missingReference, ImportColumn.ROOM_FLOOR, mapOf("value" to "T1")) +
                    refused(byName, missingReference, ImportColumn.ROOM_FLOOR, mapOf("value" to "Tầng Một")),
            )
        assertEquals(setOf(type, floor), floors.keys)
    }

    @Test fun `a room whose type is written but defined nowhere in the file, or by a name two rows share, is marked`() {
        val first = row(ImportSheet.ROOM_TYPES, ImportColumn.ROOM_TYPE_CODE to "A", ImportColumn.ROOM_TYPE_NAME to "Đôi")
        val second = row(ImportSheet.ROOM_TYPES, ImportColumn.ROOM_TYPE_CODE to "B", ImportColumn.ROOM_TYPE_NAME to "Đôi")
        val room =
            row(
                ImportSheet.ROOMS,
                ImportColumn.ROOM_CODE to "101",
                ImportColumn.ROOM_ROOM_TYPE to "Đôi",
                ImportColumn.ROOM_FLOOR to "T9",
            )
        val reports =
            listOf(
                accepted(first),
                accepted(second),
                refused(room, missingReference, ImportColumn.ROOM_ROOM_TYPE, mapOf("value" to "Đôi")),
            )
        assertEquals(setOf(ImportColumn.ROOM_ROOM_TYPE), GapMarker.cellsToFill(reports).getValue(room))
        val nowhere = row(ImportSheet.ROOMS, ImportColumn.ROOM_CODE to "102", ImportColumn.ROOM_ROOM_TYPE to "Suite")
        assertEquals(
            setOf(ImportColumn.ROOM_ROOM_TYPE, ImportColumn.ROOM_FLOOR),
            GapMarker
                .cellsToFill(
                    listOf(refused(nowhere, missingReference, ImportColumn.ROOM_ROOM_TYPE, mapOf("value" to "Suite"))),
                ).getValue(nowhere),
        )
    }

    @Test fun `rows that went well or were refused for no cell mark nothing`() {
        val floor = row(ImportSheet.FLOORS, ImportColumn.FLOOR_CODE to "T1", ImportColumn.FLOOR_NAME to "Tầng 1")
        val twin = row(ImportSheet.FLOORS, ImportColumn.FLOOR_CODE to "T1", ImportColumn.FLOOR_NAME to "Tầng 1 lại")
        assertTrue(GapMarker.cellsToFill(listOf(accepted(floor), refused(twin, "DATA_IMPORT_DUPLICATE_IN_FILE", null))).isEmpty())
    }
}
