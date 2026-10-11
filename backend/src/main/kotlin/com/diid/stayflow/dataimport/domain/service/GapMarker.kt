package com.diid.stayflow.dataimport.domain.service

import com.diid.stayflow.dataimport.domain.model.ImportColumn
import com.diid.stayflow.dataimport.domain.model.ImportRow
import com.diid.stayflow.dataimport.domain.model.ImportSheet
import com.diid.stayflow.dataimport.domain.model.RowOutcome
import com.diid.stayflow.dataimport.domain.model.RowReport
import com.diid.stayflow.dataimport.domain.model.Text

/**
 * Decides which cells of a file the owner has to fill in or correct, from the way each row was judged: the empty cells
 * the row needs and the cells whose value was refused. A cell that is in order is never marked, so the colour always
 * means "do something here".
 *
 * The import names only the first problem it meets in a row, so a row refused for something missing also shows what else
 * it lacks: the owner fixes the row in one pass instead of finding the next gap after each upload.
 */
object GapMarker {
    /**
     * Columns a new record needs all together; the import names only the first one it finds empty, so the owner is
     * shown every empty one at once. They mirror what `ImportRunner` requires of a new room type, room and item.
     */
    private val needTogether =
        listOf(
            setOf(
                ImportColumn.PRICE_DAY,
                ImportColumn.PRICE_FIRST_HOUR,
                ImportColumn.PRICE_EXTRA_HOUR,
                ImportColumn.PRICE_OVERNIGHT,
            ),
            setOf(ImportColumn.ROOM_ROOM_TYPE, ImportColumn.ROOM_FLOOR),
            setOf(ImportColumn.ITEM_TYPE, ImportColumn.ITEM_GROUP, ImportColumn.ITEM_PRICE),
        )

    /** Where a reference in a cell points: the sheet that holds the record and the columns that name it. */
    private val references =
        mapOf(
            ImportColumn.ROOM_ROOM_TYPE to (ImportSheet.ROOM_TYPES to listOf(ImportColumn.ROOM_TYPE_CODE, ImportColumn.ROOM_TYPE_NAME)),
            ImportColumn.ROOM_FLOOR to (ImportSheet.FLOORS to listOf(ImportColumn.FLOOR_CODE, ImportColumn.FLOOR_NAME)),
        )

    /** The cells to fill, by row, for every refused row of [reports]; [reports] holds every row of the file. */
    fun cellsToFill(reports: List<RowReport>): Map<ImportRow, Set<ImportColumn>> {
        val file = reports.map { it.row }
        return reports
            .filter { it.outcome == RowOutcome.ERROR }
            .mapNotNull { report ->
                val reason = checkNotNull(report.reason)
                val column = reason.column ?: return@mapNotNull null
                val cells = mutableSetOf<ImportColumn>()
                val pointsAtFileRow = reason.code == REFERENCE_MISSING && namesRowOfFile(column, reason.params["value"] as? String, file)
                if (!pointsAtFileRow) cells += column
                if (reason.code == REQUIRED_VALUE || reason.code == REFERENCE_MISSING) {
                    val siblings = needTogether.firstOrNull { column in it }.orEmpty()
                    val needed =
                        report.row.sheet.columns
                            .filter { it.required } + siblings
                    cells += needed.filter { it !in report.row.cells }
                }
                report.row to cells.toSet()
            }.filter { it.second.isNotEmpty() }
            .toMap()
    }

    /**
     * A room whose type or floor is written, and that the file itself defines on another row, is not at fault when that
     * row was refused: the room is fine once the row it points to is fixed.
     */
    private fun namesRowOfFile(
        column: ImportColumn,
        value: String?,
        file: List<ImportRow>,
    ): Boolean {
        val (sheet, naming) = references[column] ?: return false
        if (value == null) return false
        val rows = file.filter { it.sheet == sheet }
        val named = { by: ImportColumn -> rows.filter { row -> row.cells[by]?.let { Text.same(it, value) } == true } }
        return named(naming[0]).isNotEmpty() || named(naming[1]).size == 1
    }

    private const val REQUIRED_VALUE = "DATA_IMPORT_REQUIRED_VALUE"
    private const val REFERENCE_MISSING = "DATA_IMPORT_REFERENCE_MISSING"
}
