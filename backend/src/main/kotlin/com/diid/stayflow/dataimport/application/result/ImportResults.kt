package com.diid.stayflow.dataimport.application.result

/** A row the import refuses; [column] names the cell to fix when one is at fault. */
data class ImportErrorResult(
    val sheet: String,
    val row: Int,
    val code: String,
    val column: String?,
    val params: Map<String, Any>,
)

/** A row that can be imported, in the canonical form the owner confirms and the server reads again on apply. */
data class ImportRowResult(
    val sheet: String,
    val number: Int,
    val cells: Map<String, String>,
)

/**
 * A sheet of the file that was left out and why (`DATA_IMPORT_SHEET_UNKNOWN`, `DATA_IMPORT_SHEET_COLUMNS_MISSING`,
 * `DATA_IMPORT_SHEET_NOT_ALLOWED`).
 */
data class SkippedSheetResult(
    val name: String,
    val code: String,
)

/**
 * The outcome of a preview, which saves nothing, or of an apply. [rows] lists the rows to add or change so that
 * confirming sends back exactly what was shown. [errors] stops at a bounded list while [error] counts them all.
 * [readRows] is every row read from the file with its cells, refused ones included, so the owner can have the file
 * given back to complete.
 */
data class ImportReportResult(
    val applied: Boolean,
    val add: Int,
    val change: Int,
    val unchanged: Int,
    val error: Int,
    val errors: List<ImportErrorResult>,
    val rows: List<ImportRowResult>,
    val skipped: List<SkippedSheetResult>,
    val readRows: List<ImportRowResult>,
)

class ImportTemplateResult(
    val fileName: String,
    val content: ByteArray,
)

enum class DataImportOperationFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    PAYLOAD_TOO_LARGE,
    UNAVAILABLE,
}

/** Public failure of every import use case; [code] is the client contract (e.g. `DATA_IMPORT_FILE_UNREADABLE`). */
class DataImportOperationException(
    val code: String,
    val kind: DataImportOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)
