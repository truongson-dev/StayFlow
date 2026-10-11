package com.diid.stayflow.dataimport.application.command

import java.io.InputStream

/** Where a file comes from: the template StayFlow wrote, or a file another system produced. */
enum class ImportSource { TEMPLATE, EXTERNAL }

class PreviewImportCommand(
    val accommodationId: String,
    val source: ImportSource,
    val content: InputStream,
)

/** One row of a preview as the client sends it back; [sheet] and the [cells] keys are the names of the sheet and column. */
data class ConfirmedImportRow(
    val sheet: String,
    val number: Int,
    val cells: Map<String, String>,
)

data class ApplyImportCommand(
    val accommodationId: String,
    val rows: List<ConfirmedImportRow>,
)

/** The rows a preview read, to be given back as a file the owner can complete. */
data class DownloadReadFileCommand(
    val accommodationId: String,
    val rows: List<ConfirmedImportRow>,
)
