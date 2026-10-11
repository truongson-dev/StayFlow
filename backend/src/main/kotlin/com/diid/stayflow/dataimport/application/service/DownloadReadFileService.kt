package com.diid.stayflow.dataimport.application.service

import com.diid.stayflow.dataimport.application.command.DownloadReadFileCommand
import com.diid.stayflow.dataimport.application.port.inbound.DownloadReadFileUseCase
import com.diid.stayflow.dataimport.application.port.outbound.ImportTemplateWriter
import com.diid.stayflow.dataimport.application.port.outbound.ImportUnitOfWork
import com.diid.stayflow.dataimport.application.port.outbound.TemplateContent
import com.diid.stayflow.dataimport.application.port.outbound.TemplateRow
import com.diid.stayflow.dataimport.application.result.ImportTemplateResult
import com.diid.stayflow.dataimport.domain.service.GapMarker

/**
 * What a preview read, given back in the template's format so the owner completes it and uploads it the usual way.
 * Nothing of the uploaded file is kept, so the client sends the rows back; they are judged again, in a transaction
 * that is rolled back, to know which cells to colour, and the file is never understood again. It holds the sheets the
 * actor may import, each even when empty so it stays a valid template, only the rows that were read, and no code the
 * system generates.
 */
class DownloadReadFileService(
    private val access: ImportAccess,
    private val runner: ImportRunner,
    private val work: ImportUnitOfWork,
    private val writer: ImportTemplateWriter,
) : DownloadReadFileUseCase {
    override fun execute(command: DownloadReadFileCommand): ImportTemplateResult =
        dataImportOperation {
            val allowed = access.allowedSheets(command.accommodationId)
            val rows = ConfirmedRows.read(command.rows, allowed)
            val reports =
                work.dryRun { isolation ->
                    runner.run(command.accommodationId, runner.load(command.accommodationId, allowed), rows, isolation)
                }
            val toFill = GapMarker.cellsToFill(reports)
            val sheets =
                allowed.associateWith { sheet ->
                    reports
                        .map { it.row }
                        .filter { it.sheet == sheet }
                        .map { row ->
                            TemplateRow(
                                row.cells.filterKeys { !it.system },
                                toFill[row].orEmpty().filterTo(mutableSetOf()) { !it.system },
                            )
                        }
                }
            ImportTemplateResult(FILE_NAME, writer.write(TemplateContent(sheets, marked = true)))
        }

    private companion object {
        const val FILE_NAME = "stayflow-du-lieu-da-doc.xlsx"
    }
}
