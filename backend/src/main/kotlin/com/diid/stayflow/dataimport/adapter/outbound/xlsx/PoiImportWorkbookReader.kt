package com.diid.stayflow.dataimport.adapter.outbound.xlsx

import com.diid.stayflow.dataimport.application.port.outbound.ImportWorkbookReader
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.exception.DataImportFailureKind
import com.diid.stayflow.dataimport.domain.exception.invalid
import com.diid.stayflow.dataimport.domain.model.ImportLimits
import com.diid.stayflow.dataimport.domain.model.SheetContent
import com.diid.stayflow.dataimport.domain.model.SheetRow
import com.diid.stayflow.dataimport.domain.model.WorkbookContent
import org.apache.poi.openxml4j.opc.OPCPackage
import org.apache.poi.ss.usermodel.DataFormatter
import org.apache.poi.ss.util.CellReference
import org.apache.poi.util.XMLHelper
import org.apache.poi.xssf.eventusermodel.ReadOnlySharedStringsTable
import org.apache.poi.xssf.eventusermodel.XSSFReader
import org.apache.poi.xssf.eventusermodel.XSSFSheetXMLHandler
import org.apache.poi.xssf.model.StylesTable
import org.apache.poi.xssf.usermodel.XSSFComment
import org.xml.sax.InputSource
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.math.BigDecimal

/**
 * Reads an .xlsx as a stream of cells, never as a document: what the file stores is what is read (a formula gives the
 * value saved with it and is never evaluated), a file over [ImportLimits.MAX_FILE_BYTES] is refused before it is
 * opened, and POI's own zip-bomb and entity guards stay on. Anything that is not a readable .xlsx is one clean failure.
 */
class PoiImportWorkbookReader : ImportWorkbookReader {
    override fun read(content: InputStream): WorkbookContent {
        val bytes = content.readNBytes((ImportLimits.MAX_FILE_BYTES + 1).toInt())
        if (bytes.size > ImportLimits.MAX_FILE_BYTES) {
            throw DataImportFailure("DATA_IMPORT_FILE_TOO_LARGE", DataImportFailureKind.PAYLOAD_TOO_LARGE, "The file is too large")
        }
        if (bytes.isEmpty()) invalid("The file is empty", "DATA_IMPORT_FILE_UNREADABLE")
        try {
            OPCPackage.open(ByteArrayInputStream(bytes)).use { pkg -> return readSheets(pkg) }
        } catch (failure: DataImportFailure) {
            throw failure
        } catch (failure: Exception) {
            invalid("The file is not a readable spreadsheet", "DATA_IMPORT_FILE_UNREADABLE")
        }
    }

    private fun readSheets(pkg: OPCPackage): WorkbookContent {
        val reader = XSSFReader(pkg)
        val strings = ReadOnlySharedStringsTable(pkg)
        val styles = reader.stylesTable
        val sheets = mutableListOf<SheetContent>()
        val iterator = reader.sheetsData as XSSFReader.SheetIterator
        while (iterator.hasNext()) {
            iterator.next().use { stream ->
                if (sheets.size == ImportLimits.MAX_SHEETS) {
                    invalid("The file has too many sheets", "DATA_IMPORT_TOO_MANY_SHEETS", mapOf("limit" to ImportLimits.MAX_SHEETS))
                }
                sheets += readSheet(iterator.sheetName, stream, strings, styles)
            }
        }
        return WorkbookContent(sheets)
    }

    private fun readSheet(
        name: String,
        stream: InputStream,
        strings: ReadOnlySharedStringsTable,
        styles: StylesTable,
    ): SheetContent {
        val collector = SheetCollector()
        val parser = XMLHelper.newXMLReader()
        parser.contentHandler = XSSFSheetXMLHandler(styles, null, strings, collector, RawNumbers(), false)
        parser.parse(InputSource(stream))
        return SheetContent(name.take(ImportLimits.MAX_CELL_CHARS), collector.header, collector.rows, collector.overflow)
    }

    /** Numbers are read as the number stored, not as the cell format shows them (no thousands marks, currency or rounding). */
    private class RawNumbers : DataFormatter() {
        override fun formatRawCellContents(
            value: Double,
            formatIndex: Int,
            formatString: String?,
        ): String = BigDecimal.valueOf(value).stripTrailingZeros().toPlainString()
    }

    /** Keeps the first non-blank row as the header and up to [ImportLimits.MAX_ROWS] rows after it. */
    private class SheetCollector : XSSFSheetXMLHandler.SheetContentsHandler {
        var header: List<String> = emptyList()
        val rows = mutableListOf<SheetRow>()
        var overflow = false
        private var current = sortedMapOf<Int, String>()

        override fun startRow(rowNum: Int) {
            current = sortedMapOf()
        }

        override fun endRow(rowNum: Int) {
            if (current.values.all { it.isBlank() }) return
            val cells = List((current.lastKey() + 1).coerceAtMost(ImportLimits.MAX_COLUMNS)) { current[it].orEmpty() }
            when {
                header.isEmpty() -> header = cells
                rows.size >= ImportLimits.MAX_ROWS -> overflow = true
                else -> rows += SheetRow(rowNum + 1, cells)
            }
        }

        override fun cell(
            cellReference: String?,
            formattedValue: String?,
            comment: XSSFComment?,
        ) {
            val column = CellReference(cellReference).col.toInt()
            if (column < ImportLimits.MAX_COLUMNS) current[column] = formattedValue.orEmpty().take(ImportLimits.MAX_CELL_CHARS * 2)
        }
    }
}
