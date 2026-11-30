package com.diid.stayflow.dataimport.domain.service

import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.exception.DataImportFailureKind
import com.diid.stayflow.dataimport.domain.exception.invalid
import com.diid.stayflow.dataimport.domain.model.ImportColumn
import com.diid.stayflow.dataimport.domain.model.ImportLimits
import com.diid.stayflow.dataimport.domain.model.ImportRow
import com.diid.stayflow.dataimport.domain.model.ImportSheet
import com.diid.stayflow.dataimport.domain.model.Interpretation
import com.diid.stayflow.dataimport.domain.model.SheetContent
import com.diid.stayflow.dataimport.domain.model.SheetMapping
import com.diid.stayflow.dataimport.domain.model.SkippedSheet
import com.diid.stayflow.dataimport.domain.model.Text
import com.diid.stayflow.dataimport.domain.model.WorkbookContent

/** Turns what a workbook holds into import rows, once it is known which catalog and column each position means. */
object WorkbookInterpreter {
    /** The first sheet of the template explains it; it holds no data. */
    const val GUIDE_SHEET = "Hướng dẫn"

    private const val SHEET_NOT_ALLOWED = "DATA_IMPORT_SHEET_NOT_ALLOWED"

    /**
     * The mapping of a file written from the template: sheets are found by their title and columns by their header.
     * A sheet of [allowed] that lost a required column is refused whole, because the file was changed after download;
     * a sheet the importer may not use is left out later, so what it lost does not matter.
     */
    fun mapTemplate(
        content: WorkbookContent,
        allowed: Collection<ImportSheet>,
    ): List<SheetMapping> =
        content.sheets.mapIndexed { index, sheet ->
            val catalog = ImportSheet.byTitle(sheet.name)
            if (catalog == null) {
                SheetMapping(index, null, emptyMap())
            } else {
                val columns = mutableMapOf<Int, ImportColumn>()
                catalog.columns.forEach { column ->
                    val position = sheet.header.indexOfFirst { Text.header(it) == Text.header(column.header) }
                    if (position >= 0) {
                        columns[position] = column
                    } else if (column.required && catalog in allowed) {
                        throw DataImportFailure(
                            "DATA_IMPORT_TEMPLATE_COLUMN_MISSING",
                            DataImportFailureKind.INVALID_INPUT,
                            "A required column is missing",
                            mapOf("sheet" to catalog.title, "column" to column.header),
                        )
                    }
                }
                SheetMapping(index, catalog, columns)
            }
        }

    /**
     * A sheet outside [allowed] is skipped with its rows unread: the importer may not write it. A sheet that lacks a
     * required column is skipped too, but its rows are kept apart as [Interpretation.held] so they can be given back.
     */
    fun interpret(
        content: WorkbookContent,
        mappings: List<SheetMapping>,
        allowed: Collection<ImportSheet>,
    ): Interpretation {
        val byIndex = mappings.associateBy { it.index }
        val rows = mutableListOf<ImportRow>()
        val held = mutableListOf<ImportRow>()
        val skipped = mutableListOf<SkippedSheet>()
        content.sheets.forEachIndexed { index, sheet ->
            val mapping = byIndex[index]
            val catalog = mapping?.sheet
            when {
                catalog == null -> {
                    if (!Text.same(sheet.name, GUIDE_SHEET)) skipped += SkippedSheet(sheet.name, "DATA_IMPORT_SHEET_UNKNOWN")
                }

                catalog !in allowed -> {
                    skipped += SkippedSheet(sheet.name, SHEET_NOT_ALLOWED)
                }

                catalog.columns.any { it.required && it !in mapping.columns.values } -> {
                    skipped += SkippedSheet(sheet.name, "DATA_IMPORT_SHEET_COLUMNS_MISSING")
                    held += read(sheet, catalog, mapping)
                }

                sheet.overflow -> {
                    invalidRows(sheet.name)
                }

                else -> {
                    rows += read(sheet, catalog, mapping)
                }
            }
        }
        if (rows.size + held.size > ImportLimits.MAX_ROWS) invalidRows(null)
        if (rows.isEmpty() && held.isEmpty()) {
            // Rows that are there but only in catalogs the importer may not use: say so rather than call the file empty.
            skipped.firstOrNull { it.code == SHEET_NOT_ALLOWED }?.let {
                throw DataImportFailure(
                    SHEET_NOT_ALLOWED,
                    DataImportFailureKind.FORBIDDEN,
                    "The file holds rows only in catalogs the actor may not import",
                    mapOf("sheet" to it.name),
                )
            }
            invalid("The file holds no rows to import", "DATA_IMPORT_NO_DATA")
        }
        return Interpretation(rows, skipped, held)
    }

    private fun read(
        sheet: SheetContent,
        catalog: ImportSheet,
        mapping: SheetMapping,
    ): List<ImportRow> =
        sheet.rows.mapNotNull { row ->
            val cells = linkedMapOf<ImportColumn, String>()
            mapping.columns.entries.sortedBy { it.key }.forEach { (position, column) ->
                val text =
                    row.cells
                        .getOrNull(position)
                        ?.trim()
                        .orEmpty()
                if (text.isNotEmpty()) cells.putIfAbsent(column, text)
            }
            if (cells.isEmpty()) null else ImportRow(catalog, row.number, cells)
        }

    private fun invalidRows(sheet: String?): Nothing =
        invalid(
            "The file holds more rows than one import takes",
            "DATA_IMPORT_TOO_MANY_ROWS",
            listOfNotNull(sheet?.let { "sheet" to it }, "limit" to ImportLimits.MAX_ROWS).toMap(),
        )
}
