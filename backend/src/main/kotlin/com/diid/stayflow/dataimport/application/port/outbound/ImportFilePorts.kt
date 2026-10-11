package com.diid.stayflow.dataimport.application.port.outbound

import com.diid.stayflow.dataimport.domain.model.ImportColumn
import com.diid.stayflow.dataimport.domain.model.ImportSheet
import com.diid.stayflow.dataimport.domain.model.SheetMapping
import com.diid.stayflow.dataimport.domain.model.SheetSample
import com.diid.stayflow.dataimport.domain.model.WorkbookContent
import java.io.InputStream

/** Reads a spreadsheet safely: bounded size, rows and columns, cached values only, a clean failure for a bad file. */
fun interface ImportWorkbookReader {
    fun read(content: InputStream): WorkbookContent
}

/** One row of a sheet as the text the file shows; [toFill] are the columns the owner has to fill in or correct. */
data class TemplateRow(
    val cells: Map<ImportColumn, String>,
    val toFill: Set<ImportColumn> = emptySet(),
)

/**
 * What the file holds: the rows of each sheet that is written, even an empty one. [marked] is a file read from
 * another system, whose guide then explains the coloured cells.
 */
data class TemplateContent(
    val sheets: Map<ImportSheet, List<TemplateRow>>,
    val marked: Boolean = false,
)

fun interface ImportTemplateWriter {
    fun write(content: TemplateContent): ByteArray
}

/** Works out, from sheet names, headers and a few rows only, which catalog each sheet holds and what each column means. */
fun interface ImportColumnUnderstanding {
    fun understand(samples: List<SheetSample>): List<SheetMapping>
}
