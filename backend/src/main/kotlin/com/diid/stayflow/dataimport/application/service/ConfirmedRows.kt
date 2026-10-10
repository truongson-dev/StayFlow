package com.diid.stayflow.dataimport.application.service

import com.diid.stayflow.dataimport.application.command.ConfirmedImportRow
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.exception.DataImportFailureKind
import com.diid.stayflow.dataimport.domain.exception.invalid
import com.diid.stayflow.dataimport.domain.model.ImportColumn
import com.diid.stayflow.dataimport.domain.model.ImportLimits
import com.diid.stayflow.dataimport.domain.model.ImportRow
import com.diid.stayflow.dataimport.domain.model.ImportSheet

/**
 * The rows a client sends back from a preview, which is not trusted: they are read into import rows with the same
 * bounds whichever use case receives them, and one in a sheet the actor may not import refuses the whole request, as a
 * row can no more pass than a screen the actor does not hold.
 */
internal object ConfirmedRows {
    fun read(
        confirmed: List<ConfirmedImportRow>,
        allowed: Collection<ImportSheet>,
    ): List<ImportRow> {
        val rows = confirmed.map(::row)
        if (rows.isEmpty() || rows.size > ImportLimits.MAX_ROWS) {
            invalid("The rows to import are empty or too many", "DATA_IMPORT_ROWS_INVALID")
        }
        rows.firstOrNull { it.sheet !in allowed }?.let {
            throw DataImportFailure(
                "DATA_IMPORT_SHEET_NOT_ALLOWED",
                DataImportFailureKind.FORBIDDEN,
                "The actor may not import this sheet",
                mapOf("sheet" to it.sheet.name),
            )
        }
        return rows
    }

    private fun row(confirmed: ConfirmedImportRow): ImportRow {
        val sheet = ImportSheet.entries.firstOrNull { it.name == confirmed.sheet } ?: invalid("Unknown sheet", "DATA_IMPORT_ROWS_INVALID")
        val cells =
            confirmed.cells.entries.associate { (name, value) ->
                val column =
                    ImportColumn.byName(name)?.takeIf { it.sheet == sheet } ?: invalid("Unknown column", "DATA_IMPORT_ROWS_INVALID")
                column to value.trim()
            }
        if (confirmed.number < 1 || cells.isEmpty()) invalid("A confirmed row is empty", "DATA_IMPORT_ROWS_INVALID")
        return ImportRow(sheet, confirmed.number, cells.filterValues { it.isNotEmpty() })
    }
}
