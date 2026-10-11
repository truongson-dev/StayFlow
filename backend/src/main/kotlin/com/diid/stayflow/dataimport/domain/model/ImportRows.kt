package com.diid.stayflow.dataimport.domain.model

/** One row of a sheet as the file holds it: only the non-blank cells, trimmed, under the column they were read as. */
data class ImportRow(
    val sheet: ImportSheet,
    /** The row number in the spreadsheet, so the owner finds it again. */
    val number: Int,
    val cells: Map<ImportColumn, String>,
)

/** Why one row cannot be imported; [code] is the client contract and [column] names the cell to fix, when one is at fault. */
data class RowReason(
    val code: String,
    val column: ImportColumn? = null,
    val params: Map<String, Any> = emptyMap(),
)

class RowRejected(
    val reason: RowReason,
) : RuntimeException(reason.code)

enum class RowOutcome { ADD, CHANGE, UNCHANGED, ERROR }

/** What happened, or would happen, to one row. [reason] is set only for [RowOutcome.ERROR]. */
data class RowReport(
    val row: ImportRow,
    val outcome: RowOutcome,
    val reason: RowReason? = null,
)

data class ImportTally(
    val add: Int,
    val change: Int,
    val unchanged: Int,
    val error: Int,
) {
    companion object {
        fun of(reports: List<RowReport>) =
            ImportTally(
                reports.count { it.outcome == RowOutcome.ADD },
                reports.count { it.outcome == RowOutcome.CHANGE },
                reports.count { it.outcome == RowOutcome.UNCHANGED },
                reports.count { it.outcome == RowOutcome.ERROR },
            )
    }
}

/** A refusal that is the same for every row, so the file can be fixed once. */
object ImportLimits {
    const val MAX_FILE_BYTES = 2L * 1024 * 1024
    const val MAX_ROWS = 1_000
    const val MAX_SHEETS = 12
    const val MAX_COLUMNS = 50
    const val MAX_CELL_CHARS = 500
    const val MAX_LISTED_ERRORS = 200
}
