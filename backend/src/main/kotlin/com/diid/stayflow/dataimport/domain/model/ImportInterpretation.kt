package com.diid.stayflow.dataimport.domain.model

/** A sheet of the file that was left out, with the code that says why. */
data class SkippedSheet(
    val name: String,
    val code: String,
)

/**
 * The rows of every recognized sheet, in the shape the import works on. [held] are the rows of a sheet that lacks a
 * required column: they are read so the owner can complete them, but never imported.
 */
data class Interpretation(
    val rows: List<ImportRow>,
    val skipped: List<SkippedSheet>,
    val held: List<ImportRow> = emptyList(),
)
