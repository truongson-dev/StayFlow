package com.diid.stayflow.dataimport

import com.diid.stayflow.dataimport.adapter.outbound.xlsx.PoiImportTemplateWriter
import com.diid.stayflow.dataimport.adapter.outbound.xlsx.PoiImportWorkbookReader
import com.diid.stayflow.dataimport.application.command.ApplyImportCommand
import com.diid.stayflow.dataimport.application.command.ConfirmedImportRow
import com.diid.stayflow.dataimport.application.command.DownloadReadFileCommand
import com.diid.stayflow.dataimport.application.command.ImportSource
import com.diid.stayflow.dataimport.application.command.PreviewImportCommand
import com.diid.stayflow.dataimport.application.port.outbound.ImportColumnUnderstanding
import com.diid.stayflow.dataimport.application.query.DownloadImportTemplateQuery
import com.diid.stayflow.dataimport.application.result.DataImportOperationException
import com.diid.stayflow.dataimport.application.result.DataImportOperationFailureKind
import com.diid.stayflow.dataimport.application.result.ImportReportResult
import com.diid.stayflow.dataimport.application.service.ApplyImportService
import com.diid.stayflow.dataimport.application.service.DownloadImportTemplateService
import com.diid.stayflow.dataimport.application.service.DownloadReadFileService
import com.diid.stayflow.dataimport.application.service.ImportAccess
import com.diid.stayflow.dataimport.application.service.ImportPermission
import com.diid.stayflow.dataimport.application.service.ImportRunner
import com.diid.stayflow.dataimport.application.service.PreviewImportService
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.exception.DataImportFailureKind
import com.diid.stayflow.dataimport.domain.model.ImportColumn
import com.diid.stayflow.dataimport.domain.model.ImportSheet
import com.diid.stayflow.dataimport.domain.model.RateFact
import com.diid.stayflow.dataimport.domain.model.SheetMapping
import com.diid.stayflow.dataimport.domain.service.WorkbookInterpreter
import org.apache.poi.ss.usermodel.Cell
import org.apache.poi.ss.usermodel.FillPatternType
import org.apache.poi.xssf.usermodel.XSSFCellStyle
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream

class ImportServiceTest {
    private val hotel = FakeHotel()
    private val work = PassThroughWork()
    private val runner = ImportRunner(hotel, FakeRates(hotel), hotel)
    private val reader = PoiImportWorkbookReader()
    private val writer = PoiImportTemplateWriter()

    private fun access(stub: StubAccess = StubAccess()) = ImportAccess(stub.identity, stub.authorization, stub.accommodations)

    private fun workbook(vararg sheets: Pair<String, List<List<String>>>): ByteArray =
        XSSFWorkbook().use { book ->
            sheets.forEach { (name, rows) ->
                val sheet = book.createSheet(name)
                rows.forEachIndexed { r, cells ->
                    val row = sheet.createRow(r)
                    cells.forEachIndexed { c, text -> if (text.isNotEmpty()) row.createCell(c).setCellValue(text) }
                }
            }
            ByteArrayOutputStream().also { book.write(it) }.toByteArray()
        }

    private fun preview(
        bytes: ByteArray,
        understanding: ImportColumnUnderstanding = ImportColumnUnderstanding { emptyList() },
        stub: StubAccess = StubAccess(),
        source: ImportSource = ImportSource.TEMPLATE,
    ): ImportReportResult =
        PreviewImportService(
            access(stub),
            reader,
            understanding,
            runner,
            work,
        ).execute(PreviewImportCommand("hotel", source, ByteArrayInputStream(bytes)))

    private val roomTypeHeader =
        listOf(
            "Mã hạng phòng *",
            "Tên hạng phòng *",
            "Người lớn tiêu chuẩn",
            "Giá theo ngày",
            "Giá giờ đầu",
            "Giá mỗi giờ tiếp theo",
            "Giá qua đêm",
        )

    @Test fun `preview adds new records in dependency order, saves nothing durable and counts what it would do`() {
        val report =
            preview(
                workbook(
                    "Phòng" to
                        listOf(listOf("Mã phòng *", "Hạng phòng", "Tầng"), listOf("101", "DLX", "T1"), listOf("102", "Deluxe", "Tầng 1")),
                    "Hạng phòng" to listOf(roomTypeHeader, listOf("DLX", "Deluxe", "2", "500000", "100000", "50000", "400000")),
                    "Tầng" to listOf(listOf("Mã tầng *", "Tên tầng *"), listOf("T1", "Tầng 1")),
                ),
            )
        assertFalse(report.applied)
        assertEquals(4, report.add)
        assertEquals(0, report.error)
        assertEquals(listOf("FLOORS", "ROOM_TYPES", "ROOMS", "ROOMS"), report.rows.map { it.sheet })
        assertEquals(1, work.rollbacks)
        assertEquals(0, work.commits)
    }

    @Test fun `a row refused by the owning context is reported with its sheet row and cell while the others are still judged`() {
        val report =
            preview(
                workbook(
                    "Tầng" to
                        listOf(listOf("Mã tầng *", "Tên tầng *"), listOf("T1", "Tầng 1"), listOf("", "Thiếu mã"), listOf("T1", "Trùng")),
                    "Phòng" to listOf(listOf("Mã phòng *", "Hạng phòng", "Tầng"), listOf("101", "NOPE", "T1")),
                ),
            )
        assertEquals(1, report.add)
        assertEquals(3, report.error)
        val byRow = report.errors.associateBy { it.sheet to it.row }
        assertEquals("DATA_IMPORT_REQUIRED_VALUE", byRow.getValue("FLOORS" to 3).code)
        assertEquals("FLOOR_CODE", byRow.getValue("FLOORS" to 3).column)
        assertEquals("DATA_IMPORT_DUPLICATE_IN_FILE", byRow.getValue("FLOORS" to 4).code)
        assertEquals("DATA_IMPORT_REFERENCE_MISSING", byRow.getValue("ROOMS" to 2).code)
        assertEquals("ROOM_ROOM_TYPE", byRow.getValue("ROOMS" to 2).column)
    }

    @Test fun `a room type needs all four prices when new and keeps its capacity when the cell is blank on an existing one`() {
        val missing = preview(workbook("Hạng phòng" to listOf(roomTypeHeader, listOf("DLX", "Deluxe", "2", "500000", "", "", ""))))
        assertEquals("DATA_IMPORT_REQUIRED_VALUE", missing.errors.single().code)
        assertEquals("PRICE_FIRST_HOUR", missing.errors.single().column)
        val saved = hotel.saveRoomType("hotel", null, "DLX", "Deluxe", 3, 1, 4, 2)
        hotel.saveRate(saved.id, RateFact(1, 2, 3, 4))
        val report = preview(workbook("Hạng phòng" to listOf(roomTypeHeader, listOf("DLX", "Deluxe", "", "", "", "", ""))))
        assertEquals(1, report.unchanged)
    }

    @Test fun `goods need a unit and services default it, as the item form does`() {
        val report =
            preview(
                workbook(
                    "Mặt hàng" to
                        listOf(
                            listOf("Tên mặt hàng *", "Loại", "Nhóm", "Giá bán (VND)", "Đơn vị tính"),
                            listOf("Nước suối", "Hàng hóa", "Minibar", "10.000", ""),
                            listOf("Giặt ủi", "Dịch vụ", "Giặt ủi", "50.000", ""),
                            listOf("Bia", "Hàng hóa", "Ăn uống", "20.000", "lon"),
                        ),
                ),
            )
        assertEquals(2, report.add)
        assertEquals("ITEM_UNIT", report.errors.single().column)
        assertEquals(2, report.errors.single().row)
    }

    @Test fun `apply imports everything in one commit and refuses the whole batch when a row fails`() {
        val rows = listOf(ConfirmedImportRow("FLOORS", 2, mapOf("FLOOR_CODE" to "T1", "FLOOR_NAME" to "Tầng 1")))
        val ok = ApplyImportService(access(), runner, work).execute(ApplyImportCommand("hotel", rows))
        assertTrue(ok.applied)
        assertEquals(1, work.commits)
        val bad = rows + ConfirmedImportRow("FLOORS", 3, mapOf("FLOOR_CODE" to "T2"))
        val refused = ApplyImportService(access(), runner, work).execute(ApplyImportCommand("hotel", bad))
        assertFalse(refused.applied)
        assertEquals(1, work.rollbacks)
        assertEquals(1, refused.error)
    }

    @Test fun `apply refuses names of sheets and columns it does not know and an empty or oversized batch`() {
        fun code(rows: List<ConfirmedImportRow>) =
            assertThrows(DataImportOperationException::class.java) {
                ApplyImportService(access(), runner, work).execute(ApplyImportCommand("hotel", rows))
            }.code
        assertEquals("DATA_IMPORT_ROWS_INVALID", code(emptyList()))
        assertEquals("DATA_IMPORT_ROWS_INVALID", code(listOf(ConfirmedImportRow("NOPE", 2, mapOf("FLOOR_CODE" to "T1")))))
        assertEquals("DATA_IMPORT_ROWS_INVALID", code(listOf(ConfirmedImportRow("FLOORS", 2, mapOf("ROOM_CODE" to "T1")))))
        assertEquals("DATA_IMPORT_ROWS_INVALID", code(List(1001) { ConfirmedImportRow("FLOORS", it + 2, mapOf("FLOOR_CODE" to "T$it")) }))
    }

    @Test fun `a hotel on an external PMS is refused`() {
        val external =
            assertThrows(DataImportOperationException::class.java) {
                preview(
                    workbook("Tầng" to listOf(listOf("Mã tầng *", "Tên tầng *"), listOf("T1", "x"))),
                    stub = StubAccess(native = false),
                )
            }
        assertEquals("DATA_IMPORT_PMS_MODE_EXTERNAL", external.code)
        assertEquals(DataImportOperationFailureKind.CONFLICT, external.kind)
    }

    private fun allowed(stub: StubAccess) = access(stub).allowedSheets("hotel")

    @Test fun `an actor imports exactly the sheets whose permissions all hold`() {
        assertEquals(ImportSheet.entries, allowed(StubAccess()))
        ImportSheet.entries.forEach { sheet -> assertEquals(listOf(sheet), allowed(StubAccess.holding(sheet)), sheet.name) }
        assertEquals(
            listOf(ImportSheet.FLOORS, ImportSheet.SUPPLIERS),
            allowed(StubAccess.holding(ImportSheet.FLOORS, ImportSheet.SUPPLIERS)),
        )
        assertEquals(
            listOf(ImportSheet.FLOORS, ImportSheet.ROOM_TYPES, ImportSheet.ROOMS, ImportSheet.SUPPLIERS),
            allowed(StubAccess(denied = listOf("inventory.item.manage"))),
        )
        assertEquals(
            listOf(ImportSheet.FLOORS, ImportSheet.ROOMS, ImportSheet.ITEMS, ImportSheet.SUPPLIERS),
            allowed(StubAccess(denied = listOf("pricing.rate.update"))),
        )
    }

    @Test fun `every permission is asked once and the accommodation is read only after the sheets are known`() {
        val stub = StubAccess(denied = listOf("inventory.item.read"))
        access(stub).allowedSheets("hotel")
        assertEquals(ImportPermission.all, stub.asked)
        assertEquals(stub.asked.distinct(), stub.asked)
        assertEquals(1, stub.accommodationsRead)
    }

    @Test fun `an actor who may import no sheet is refused as a denied action, keeping the plan requirement, before the hotel is read`() {
        val stub = StubAccess(denied = ImportPermission.all, deniedCode = "SUBSCRIPTION_EXPIRED")
        val denied = assertThrows(DataImportFailure::class.java) { access(stub).allowedSheets("hotel") }
        assertEquals(DataImportFailureKind.FORBIDDEN, denied.kind)
        assertEquals("SUBSCRIPTION_EXPIRED", denied.code)
        assertEquals(0, stub.accommodationsRead)
        val plain = assertThrows(DataImportFailure::class.java) { access(StubAccess(denied = ImportPermission.all)).allowedSheets("hotel") }
        assertEquals("DATA_IMPORT_FORBIDDEN", plain.code)
    }

    @Test fun `a failure that is not a missing permission stops the import whatever else is held`() {
        listOf(DataImportFailureKind.UNAUTHENTICATED, DataImportFailureKind.NOT_FOUND).forEach { kind ->
            val stub = StubAccess(denied = listOf("inventory.supplier.read"), deniedKind = kind)
            val failure = assertThrows(DataImportFailure::class.java) { access(stub).allowedSheets("hotel") }
            assertEquals(kind, failure.kind)
            assertEquals(0, stub.accommodationsRead)
        }
    }

    private val starter get() = StubAccess(denied = ImportPermission.of(ImportSheet.ITEMS) + ImportPermission.of(ImportSheet.SUPPLIERS))

    @Test fun `a sheet the actor may not import is skipped in the preview and none of its rows runs or is read`() {
        hotel.createItem("hotel", "Nước suối", "GOODS", "MINIBAR", "chai", 10_000, true, 5)
        val report =
            preview(
                workbook(
                    "Tầng" to listOf(listOf("Mã tầng *", "Tên tầng *"), listOf("T1", "Tầng 1")),
                    "Mặt hàng" to listOf(listOf("Tên mặt hàng *", "Giá bán (VND)"), listOf("Nước suối", "12.000"), listOf("Bia", "20.000")),
                    "Nhà cung cấp" to listOf(listOf("Tên nhà cung cấp *"), listOf("Công ty A")),
                ),
                stub = starter,
            )
        assertEquals(listOf("FLOORS"), report.rows.map { it.sheet })
        assertEquals(1, report.add)
        assertEquals(0, report.error)
        assertEquals(
            mapOf("Mặt hàng" to "DATA_IMPORT_SHEET_NOT_ALLOWED", "Nhà cung cấp" to "DATA_IMPORT_SHEET_NOT_ALLOWED"),
            report.skipped.associate { it.name to it.code },
        )
        assertEquals(listOf("property", "rates"), hotel.reads)
        assertEquals(1, hotel.items.size)
    }

    @Test fun `a file from another system is understood whole but a refused catalog in it is skipped after the mapping`() {
        val bytes =
            workbook(
                "Danh mục hàng" to listOf(listOf("Tên", "Giá"), listOf("Nước suối", "10000")),
                "Tầng lầu" to listOf(listOf("Mã", "Tên"), listOf("T1", "Tầng 1")),
            )
        val seen = mutableListOf<List<String>>()
        val understanding =
            ImportColumnUnderstanding { samples ->
                samples.forEach { seen += listOf(it.name) }
                listOf(
                    SheetMapping(0, ImportSheet.ITEMS, mapOf(0 to ImportColumn.ITEM_NAME, 1 to ImportColumn.ITEM_PRICE)),
                    SheetMapping(1, ImportSheet.FLOORS, mapOf(0 to ImportColumn.FLOOR_CODE, 1 to ImportColumn.FLOOR_NAME)),
                )
            }
        val report = preview(bytes, understanding, starter, ImportSource.EXTERNAL)
        assertEquals(listOf(listOf("Danh mục hàng"), listOf("Tầng lầu")), seen)
        assertEquals(listOf("FLOORS"), report.rows.map { it.sheet })
        assertEquals(listOf("Danh mục hàng" to "DATA_IMPORT_SHEET_NOT_ALLOWED"), report.skipped.map { it.name to it.code })
        assertEquals(listOf("property", "rates"), hotel.reads)
    }

    @Test fun `a confirmed row in a sheet the actor may not import refuses the whole request before anything runs`() {
        val rows =
            listOf(
                ConfirmedImportRow("FLOORS", 2, mapOf("FLOOR_CODE" to "T1", "FLOOR_NAME" to "Tầng 1")),
                ConfirmedImportRow("ITEMS", 2, mapOf("ITEM_NAME" to "Bia")),
            )
        val refused =
            assertThrows(DataImportOperationException::class.java) {
                ApplyImportService(access(starter), runner, work).execute(ApplyImportCommand("hotel", rows))
            }
        assertEquals(DataImportOperationFailureKind.FORBIDDEN, refused.kind)
        assertEquals("DATA_IMPORT_SHEET_NOT_ALLOWED", refused.code)
        assertEquals(mapOf("sheet" to "ITEMS"), refused.params)
        assertEquals(0, work.commits + work.rollbacks)
        assertTrue(hotel.reads.isEmpty())
        assertTrue(hotel.floors.isEmpty())
        val kept = ApplyImportService(access(starter), runner, work).execute(ApplyImportCommand("hotel", rows.take(1)))
        assertTrue(kept.applied)
        assertEquals(listOf("property", "rates"), hotel.reads)
    }

    private fun entries(file: ByteArray): Map<String, List<String>> =
        XSSFWorkbook(ByteArrayInputStream(file)).use { book ->
            book.associate { sheet -> sheet.sheetName to sheet.map { row -> row.joinToString(" ") { it.toString() } } }
        }

    @Test fun `the template carries only the sheets the actor may import, reads only those catalogs and guides only through them`() {
        hotel.createItem("hotel", "Nước suối", "GOODS", "MINIBAR", "chai", 10_000, true, 5)
        hotel.createSupplier("hotel", "Công ty A", "0901", null, null, null, null)
        val floor = hotel.saveFloor("hotel", null, "T1", "Tầng 1", 1)
        val file = DownloadImportTemplateService(access(starter), runner, work, writer).execute(DownloadImportTemplateQuery("hotel"))
        val sheets = entries(file.content)
        assertEquals(listOf("Hướng dẫn", "Tầng", "Hạng phòng", "Phòng"), sheets.keys.toList())
        assertEquals(listOf("property", "rates"), hotel.reads)
        assertEquals(listOf(floor.code), sheets.getValue("Tầng").drop(1).map { it.substringBefore(" ") })
        val guide = sheets.getValue("Hướng dẫn").joinToString("\n")
        listOf("Mặt hàng", "mặt hàng", "Nhà cung cấp", "nhà cung cấp", "Mã mặt hàng").forEach { assertFalse(guide.contains(it), it) }
        listOf("Tầng", "Hạng phòng", "Phòng", "Mã tầng", "Mã hạng phòng", "Mã phòng").forEach { assertTrue(guide.contains(it), it) }
    }

    @Test fun `a template for an actor who may import only items and suppliers reads no property catalog`() {
        hotel.createItem("hotel", "Nước suối", "GOODS", "MINIBAR", "chai", 10_000, true, 5)
        val stub = StubAccess.holding(ImportSheet.ITEMS, ImportSheet.SUPPLIERS)
        val file = DownloadImportTemplateService(access(stub), runner, work, writer).execute(DownloadImportTemplateQuery("hotel"))
        assertEquals(listOf("Hướng dẫn", "Mặt hàng", "Nhà cung cấp"), entries(file.content).keys.toList())
        assertEquals(listOf("items", "suppliers"), hotel.reads)
        val guide = entries(file.content).getValue("Hướng dẫn").joinToString("\n")
        assertFalse(guide.contains("Mã tầng"))
        assertFalse(guide.contains("Hạng phòng"))
    }

    @Test fun `a file from another system goes through the understanding and only fitting positions are kept`() {
        val bytes = workbook("Sheet1" to listOf(listOf("Mã", "Tên", "Linh tinh"), listOf("T1", "Tầng 1", "x")))
        val understanding =
            ImportColumnUnderstanding {
                listOf(
                    SheetMapping(
                        0,
                        ImportSheet.FLOORS,
                        mapOf(
                            0 to ImportColumn.FLOOR_CODE,
                            1 to ImportColumn.FLOOR_NAME,
                            9 to ImportColumn.FLOOR_ORDER,
                            2 to ImportColumn.ITEM_NAME,
                        ),
                    ),
                )
            }
        val report = preview(bytes, understanding, source = ImportSource.EXTERNAL)
        assertEquals(1, report.add)
        assertEquals(mapOf("FLOOR_CODE" to "T1", "FLOOR_NAME" to "Tầng 1"), report.rows.single().cells)
    }

    @Test fun `a file that is not a spreadsheet, is empty or is too large gives a clean refusal`() {
        fun code(bytes: ByteArray) = assertThrows(DataImportOperationException::class.java) { preview(bytes) }.code
        assertEquals("DATA_IMPORT_FILE_UNREADABLE", code("not a spreadsheet".toByteArray()))
        assertEquals("DATA_IMPORT_FILE_UNREADABLE", code(ByteArray(0)))
        assertEquals("DATA_IMPORT_FILE_TOO_LARGE", code(ByteArray(2 * 1024 * 1024 + 1)))
    }

    @Test fun `the template carries the hotel's own active records and reads back as the same rows`() {
        val floor = hotel.saveFloor("hotel", null, "T1", "Tầng 1", 1)
        val type = hotel.saveRoomType("hotel", null, "DLX", "Deluxe", 2, 0, 2, 0)
        hotel.saveRate(type.id, RateFact(500_000, 100_000, 50_000, 400_000))
        hotel.saveRoom("hotel", null, "101", null, type.id, floor.id, "ready")
        hotel.createItem("hotel", "Nước suối", "GOODS", "MINIBAR", "chai", 10_000, true, 5)
        hotel.createSupplier("hotel", "Công ty A", "0901", null, null, null, null)
        val file = DownloadImportTemplateService(access(), runner, work, writer).execute(DownloadImportTemplateQuery("hotel"))
        val report = preview(file.content)
        assertEquals(0, report.error)
        assertEquals(5, report.unchanged)
        assertEquals(0, report.add + report.change)
    }

    private fun readFile(
        rows: List<ConfirmedImportRow>,
        stub: StubAccess = StubAccess(),
        unit: PassThroughWork = work,
    ) = DownloadReadFileService(access(stub), runner, unit, writer).execute(DownloadReadFileCommand("hotel", rows))

    private fun confirmed(report: ImportReportResult) = report.readRows.map { ConfirmedImportRow(it.sheet, it.number, it.cells) }

    /** The cells a person is asked to fill in, by sheet, as `row number: column header`. */
    private fun coloured(file: ByteArray): Map<String, Set<String>> =
        XSSFWorkbook(ByteArrayInputStream(file)).use { book ->
            book
                .filter { it.sheetName != WorkbookInterpreter.GUIDE_SHEET }
                .associate { sheet ->
                    val header = sheet.getRow(0).map { it.stringCellValue.removeSuffix(" *") }
                    sheet.sheetName to
                        sheet
                            .drop(1)
                            .flatMap { row ->
                                row.filter { isFlagged(it) }.map {
                                    "${row.rowNum + 1}: ${header[it.columnIndex]}"
                                }
                            }.toSet()
                }
        }

    private val gapsFile =
        workbook(
            "Tầng lầu" to listOf(listOf("Mã", "Tên"), listOf("T1", "Tầng 1")),
            "Loại phòng" to listOf(listOf("Mã", "Tên", "Giá ngày"), listOf("DLX", "Deluxe", "500000")),
            "Danh sách phòng" to
                listOf(
                    listOf("Số phòng", "Loại", "Tầng"),
                    listOf("101", "DLX", "T1"),
                    listOf("102", "Suite", "T1"),
                    listOf("103", "DLX", ""),
                ),
        )

    private val gapsUnderstanding =
        ImportColumnUnderstanding {
            listOf(
                SheetMapping(0, ImportSheet.FLOORS, mapOf(0 to ImportColumn.FLOOR_CODE, 1 to ImportColumn.FLOOR_NAME)),
                SheetMapping(
                    1,
                    ImportSheet.ROOM_TYPES,
                    mapOf(0 to ImportColumn.ROOM_TYPE_CODE, 1 to ImportColumn.ROOM_TYPE_NAME, 2 to ImportColumn.PRICE_DAY),
                ),
                SheetMapping(
                    2,
                    ImportSheet.ROOMS,
                    mapOf(0 to ImportColumn.ROOM_CODE, 1 to ImportColumn.ROOM_ROOM_TYPE, 2 to ImportColumn.ROOM_FLOOR),
                ),
            )
        }

    @Test fun `a preview lists every row it read with its cells, the refused ones too, while rows stays what would be imported`() {
        val report = preview(gapsFile, gapsUnderstanding, source = ImportSource.EXTERNAL)
        assertEquals(1, report.add)
        assertEquals(listOf("FLOORS"), report.rows.map { it.sheet })
        assertEquals(
            listOf("FLOORS" to 2, "ROOM_TYPES" to 2, "ROOMS" to 2, "ROOMS" to 3, "ROOMS" to 4),
            report.readRows.map { it.sheet to it.number },
        )
        assertEquals(mapOf("ROOM_CODE" to "103", "ROOM_ROOM_TYPE" to "DLX"), report.readRows.last().cells)
        assertEquals(4, report.error)
    }

    @Test fun `a sheet that lacks a required column is not imported but its rows are given back to complete`() {
        val bytes =
            workbook(
                "Phòng" to listOf(listOf("Loại", "Tầng"), listOf("DLX", "T1")),
                "Tầng" to listOf(listOf("Mã", "Tên"), listOf("T1", "Tầng 1")),
            )
        val understanding =
            ImportColumnUnderstanding {
                listOf(
                    SheetMapping(0, ImportSheet.ROOMS, mapOf(0 to ImportColumn.ROOM_ROOM_TYPE, 1 to ImportColumn.ROOM_FLOOR)),
                    SheetMapping(1, ImportSheet.FLOORS, mapOf(0 to ImportColumn.FLOOR_CODE, 1 to ImportColumn.FLOOR_NAME)),
                )
            }
        val report = preview(bytes, understanding, source = ImportSource.EXTERNAL)
        assertEquals(listOf("Phòng" to "DATA_IMPORT_SHEET_COLUMNS_MISSING"), report.skipped.map { it.name to it.code })
        assertEquals(listOf("FLOORS"), report.rows.map { it.sheet })
        assertEquals(listOf("FLOORS", "ROOMS"), report.readRows.map { it.sheet })
        val file = readFile(confirmed(report)).content
        assertEquals(setOf("2: Mã phòng"), coloured(file).getValue("Phòng"))
    }

    @Test fun `the file read is a template with the cells to fill coloured and none that is in order`() {
        val read = confirmed(preview(gapsFile, gapsUnderstanding, source = ImportSource.EXTERNAL))
        val file = readFile(read).content
        val sheets = entries(file)
        assertEquals(listOf("Hướng dẫn") + ImportSheet.entries.map { it.title }, sheets.keys.toList())
        assertEquals(
            mapOf(
                "Tầng" to emptySet(),
                "Hạng phòng" to setOf("2: Giá giờ đầu", "2: Giá mỗi giờ tiếp theo", "2: Giá qua đêm"),
                // 101 and 103 name a type the file defines but that was refused: fine once the type is fixed. 103 lacks its floor.
                // 102 names a type that is nowhere.
                "Phòng" to setOf("3: Hạng phòng", "4: Tầng"),
                "Mặt hàng" to emptySet(),
                "Nhà cung cấp" to emptySet(),
            ),
            coloured(file),
        )
        assertTrue(sheets.getValue("Hướng dẫn").joinToString("\n").contains("Ô tô màu vàng"))
        assertEquals(
            listOf("Mã phòng *", "Tên phòng", "Hạng phòng", "Tầng"),
            XSSFWorkbook(ByteArrayInputStream(file)).use { book ->
                book.getSheet("Phòng").getRow(0).map { it.stringCellValue }
            },
        )
    }

    @Test fun `the file read holds only what was read, no record of the hotel and no code the system makes`() {
        hotel.saveFloor("hotel", null, "T9", "Tầng 9", 9)
        hotel.createItem("hotel", "Nước suối", "GOODS", "MINIBAR", "chai", 10_000, true, 5)
        val read =
            listOf(
                ConfirmedImportRow("FLOORS", 5, mapOf("FLOOR_CODE" to "T1", "FLOOR_NAME" to "Tầng 1")),
                ConfirmedImportRow("ITEMS", 7, mapOf("ITEM_CODE" to "MH1", "ITEM_NAME" to "Nước suối", "ITEM_PRICE" to "12.000 đ")),
            )
        val file = readFile(read).content
        val sheets = entries(file)
        assertEquals(listOf("T1 Tầng 1"), sheets.getValue("Tầng").drop(1))
        assertEquals(listOf("Nước suối 12.000 đ"), sheets.getValue("Mặt hàng").drop(1))
        assertEquals(emptyList<String>(), sheets.getValue("Phòng").drop(1))
        assertEquals(0, work.commits)
    }

    @Test fun `the file read never asks for the file to be understood again and judges its rows in a rolled back transaction`() {
        val read = confirmed(preview(gapsFile, gapsUnderstanding, source = ImportSource.EXTERNAL))
        hotel.floors.clear()
        val unit = PassThroughWork(hotel)
        readFile(read, unit = unit)
        assertEquals(1, unit.rollbacks)
        assertEquals(0, unit.commits)
        assertTrue(hotel.floors.isEmpty())
    }

    @Test fun `the file read holds only the sheets the actor may import and refuses the rows of any other`() {
        val file =
            readFile(
                listOf(ConfirmedImportRow("FLOORS", 2, mapOf("FLOOR_CODE" to "T1", "FLOOR_NAME" to "Tầng 1"))),
                starter,
            ).content
        assertEquals(listOf("Hướng dẫn", "Tầng", "Hạng phòng", "Phòng"), entries(file).keys.toList())
        val guide = entries(file).getValue("Hướng dẫn").joinToString("\n")
        listOf("Mặt hàng", "Nhà cung cấp").forEach { assertFalse(guide.contains(it), it) }
        val unit = PassThroughWork(hotel)
        val refused =
            assertThrows(DataImportOperationException::class.java) {
                readFile(listOf(ConfirmedImportRow("ITEMS", 2, mapOf("ITEM_NAME" to "Bia"))), starter, unit)
            }
        assertEquals(DataImportOperationFailureKind.FORBIDDEN, refused.kind)
        assertEquals("DATA_IMPORT_SHEET_NOT_ALLOWED", refused.code)
        assertEquals(0, unit.rollbacks)
        val none =
            assertThrows(DataImportOperationException::class.java) { readFile(emptyList(), StubAccess(denied = ImportPermission.all)) }
        assertEquals(DataImportOperationFailureKind.FORBIDDEN, none.kind)
    }

    @Test fun `the file read has the limits of an import on the rows it takes`() {
        fun code(rows: List<ConfirmedImportRow>) = assertThrows(DataImportOperationException::class.java) { readFile(rows) }.code
        assertEquals("DATA_IMPORT_ROWS_INVALID", code(emptyList()))
        assertEquals("DATA_IMPORT_ROWS_INVALID", code(listOf(ConfirmedImportRow("NOPE", 2, mapOf("FLOOR_CODE" to "T1")))))
        assertEquals("DATA_IMPORT_ROWS_INVALID", code(List(1001) { ConfirmedImportRow("FLOORS", it + 2, mapOf("FLOOR_CODE" to "T$it")) }))
    }

    @Test fun `a value that is not a plain number stays as the other file wrote it`() {
        val file =
            readFile(
                listOf(
                    ConfirmedImportRow(
                        "ROOM_TYPES",
                        2,
                        mapOf(
                            "ROOM_TYPE_CODE" to "DLX",
                            "PRICE_DAY" to "500.000đ",
                            "PRICE_OVERNIGHT" to "400000",
                        ),
                    ),
                ),
            ).content
        XSSFWorkbook(ByteArrayInputStream(file)).use { book ->
            val row = book.getSheet("Hạng phòng").getRow(1)
            val header = book.getSheet("Hạng phòng").getRow(0).map { it.stringCellValue.removeSuffix(" *") }
            assertEquals("500.000đ", row.getCell(header.indexOf("Giá theo ngày")).stringCellValue)
            assertEquals(400_000.0, row.getCell(header.indexOf("Giá qua đêm")).numericCellValue)
        }
    }

    private fun isFlagged(cell: Cell) = (cell.cellStyle as XSSFCellStyle).fillPattern == FillPatternType.SOLID_FOREGROUND

    /** Fills every coloured cell of [sheet] with a number, as the owner would after reading the file. */
    private fun fill(
        file: ByteArray,
        sheet: String,
        value: Double,
    ): ByteArray =
        XSSFWorkbook(ByteArrayInputStream(file)).use { book ->
            book.getSheet(sheet).drop(1).forEach { row ->
                row.filter { isFlagged(it) }.forEach {
                    it.setCellValue(
                        value,
                    )
                }
            }
            ByteArrayOutputStream().also { book.write(it) }.toByteArray()
        }

    @Test fun `a file from another system round trips through the file read and imports once the coloured cells are filled`() {
        val unit = PassThroughWork(hotel)
        val rehearsal = PreviewImportService(access(), reader, gapsUnderstanding, runner, unit)
        val first = rehearsal.execute(PreviewImportCommand("hotel", ImportSource.EXTERNAL, ByteArrayInputStream(gapsFile)))
        val errorsOf = { report: ImportReportResult -> report.errors.map { Triple(it.sheet, it.code, it.column) }.toSet() }
        assertEquals(
            setOf(
                Triple("ROOM_TYPES", "DATA_IMPORT_REQUIRED_VALUE", "PRICE_FIRST_HOUR"),
                Triple("ROOMS", "DATA_IMPORT_REFERENCE_MISSING", "ROOM_ROOM_TYPE"),
            ),
            errorsOf(first),
        )

        val file = readFile(confirmed(first), unit = unit).content
        val unfilled = rehearsal.execute(PreviewImportCommand("hotel", ImportSource.TEMPLATE, ByteArrayInputStream(file)))
        assertEquals(errorsOf(first), errorsOf(unfilled))

        // The owner gives the type its prices and 102 a type that exists; 103 still needs a floor.
        val priced = fill(file, "Hạng phòng", 100_000.0)
        val typed =
            XSSFWorkbook(ByteArrayInputStream(priced)).use { book ->
                val rooms = book.getSheet("Phòng")
                rooms.getRow(2).getCell(2).setCellValue("DLX")
                rooms.getRow(3).getCell(3).setCellValue("T1")
                ByteArrayOutputStream().also { book.write(it) }.toByteArray()
            }
        val filled = rehearsal.execute(PreviewImportCommand("hotel", ImportSource.TEMPLATE, ByteArrayInputStream(typed)))
        assertEquals(0, filled.error, filled.errors.toString())
        assertEquals(5, filled.add)
        assertTrue(hotel.floors.isEmpty())

        val applied =
            ApplyImportService(access(), runner, unit).execute(
                ApplyImportCommand(
                    "hotel",
                    filled.rows.map {
                        ConfirmedImportRow(it.sheet, it.number, it.cells)
                    },
                ),
            )
        assertTrue(applied.applied)
        assertEquals(
            setOf("101", "102", "103"),
            hotel.rooms.values
                .map { it.code }
                .toSet(),
        )
        assertEquals(1, hotel.roomTypes.size)
        assertEquals(
            100_000L,
            hotel.rates.values
                .single()
                .firstHour,
        )
    }
}
