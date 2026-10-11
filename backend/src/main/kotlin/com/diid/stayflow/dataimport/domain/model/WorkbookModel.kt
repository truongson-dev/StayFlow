package com.diid.stayflow.dataimport.domain.model

/** One row of a sheet as read: the cell texts by position, blank cells as empty text. */
data class SheetRow(
    val number: Int,
    val cells: List<String>,
)

/**
 * One sheet as read. [header] is its first non-blank row. A sheet with more rows than the reader keeps is [overflow]
 * and holds none, because only the sheets that map onto a catalog are refused for their size.
 */
data class SheetContent(
    val name: String,
    val header: List<String>,
    val rows: List<SheetRow>,
    val overflow: Boolean = false,
)

data class WorkbookContent(
    val sheets: List<SheetContent>,
)

/** A sheet shown to the understanding of a foreign file: its name, header and a few rows. */
data class SheetSample(
    val index: Int,
    val name: String,
    val header: List<String>,
    val rows: List<List<String>>,
)

/** The decision for one sheet: the catalog it holds (null when none) and the catalog column of each position. */
data class SheetMapping(
    val index: Int,
    val sheet: ImportSheet?,
    val columns: Map<Int, ImportColumn>,
)
