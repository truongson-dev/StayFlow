package com.diid.stayflow.dataimport

import com.diid.stayflow.dataimport.adapter.outbound.xlsx.PoiImportWorkbookReader
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.model.ImportLimits
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream

class PoiImportWorkbookReaderTest {
    private val reader = PoiImportWorkbookReader()

    private fun bytes(build: (XSSFWorkbook) -> Unit): ByteArray =
        XSSFWorkbook().use { book ->
            build(book)
            ByteArrayOutputStream().also { book.write(it) }.toByteArray()
        }

    private fun read(bytes: ByteArray) = reader.read(ByteArrayInputStream(bytes))

    @Test fun `numbers come back as the number stored and not as the cell format shows it`() {
        val content =
            read(
                bytes { book ->
                    val sheet = book.createSheet("Mặt hàng")
                    sheet.createRow(0).createCell(0).setCellValue("Giá")
                    val row = sheet.createRow(1)
                    row.createCell(0).apply {
                        setCellValue(1_500_000.0)
                        cellStyle = book.createCellStyle().apply { dataFormat = book.createDataFormat().getFormat("#,##0 \"₫\"") }
                    }
                    row.createCell(1).setCellValue(12.5)
                },
            )
        assertEquals(
            listOf("1500000", "12.5"),
            content.sheets
                .single()
                .rows
                .single()
                .cells,
        )
        assertEquals(
            2,
            content.sheets
                .single()
                .rows
                .single()
                .number,
        )
    }

    @Test fun `a formula gives the value saved with it and is never evaluated`() {
        val content =
            read(
                bytes { book ->
                    val sheet = book.createSheet("Tầng")
                    sheet.createRow(0).apply {
                        createCell(0).setCellValue("Mã tầng")
                        createCell(1).setCellValue("Tên tầng")
                    }
                    sheet.createRow(1).apply {
                        createCell(0).cellFormula = "1+1"
                        createCell(1).setCellValue("Tầng một")
                    }
                },
            )
        assertEquals(
            listOf(listOf("", "Tầng một")),
            content.sheets
                .single()
                .rows
                .map { it.cells },
        )
    }

    @Test fun `blank rows are dropped and the first non blank row is the header`() {
        val content =
            read(
                bytes { book ->
                    val sheet = book.createSheet("Tầng")
                    sheet.createRow(2).createCell(0).setCellValue("Mã tầng")
                    sheet.createRow(4).createCell(1).setCellValue("T1")
                },
            )
        assertEquals(listOf("Mã tầng"), content.sheets.single().header)
        assertEquals(
            listOf("", "T1"),
            content.sheets
                .single()
                .rows
                .single()
                .cells,
        )
        assertEquals(
            5,
            content.sheets
                .single()
                .rows
                .single()
                .number,
        )
    }

    @Test fun `a sheet with more rows than one import takes is marked and keeps only the bound`() {
        val content =
            read(
                bytes { book ->
                    val sheet = book.createSheet("Tầng")
                    sheet.createRow(0).createCell(0).setCellValue("Mã tầng")
                    repeat(ImportLimits.MAX_ROWS + 5) { sheet.createRow(it + 1).createCell(0).setCellValue("T$it") }
                },
            )
        assertTrue(content.sheets.single().overflow)
        assertEquals(
            ImportLimits.MAX_ROWS,
            content.sheets
                .single()
                .rows.size,
        )
    }

    @Test fun `columns past the bound are not read`() {
        val content =
            read(
                bytes { book ->
                    val row = book.createSheet("Tầng").createRow(0)
                    repeat(ImportLimits.MAX_COLUMNS + 10) { row.createCell(it).setCellValue("c$it") }
                },
            )
        assertEquals(
            ImportLimits.MAX_COLUMNS,
            content.sheets
                .single()
                .header.size,
        )
    }

    @Test fun `a workbook with too many sheets is refused`() {
        val failure =
            assertThrows(DataImportFailure::class.java) {
                read(
                    bytes { book ->
                        repeat(ImportLimits.MAX_SHEETS + 1) { book.createSheet("s$it") }
                    },
                )
            }
        assertEquals("DATA_IMPORT_TOO_MANY_SHEETS", failure.code)
    }

    @Test fun `bytes that are not a workbook are refused cleanly and a file over the size limit is refused before opening`() {
        assertEquals("DATA_IMPORT_FILE_UNREADABLE", assertThrows(DataImportFailure::class.java) { read("PK garbage".toByteArray()) }.code)
        assertEquals(
            "DATA_IMPORT_FILE_TOO_LARGE",
            assertThrows(DataImportFailure::class.java) {
                read(
                    ByteArray(ImportLimits.MAX_FILE_BYTES.toInt() + 1),
                )
            }.code,
        )
        assertFalse(ImportLimits.MAX_FILE_BYTES > 10 * 1024 * 1024)
    }
}
