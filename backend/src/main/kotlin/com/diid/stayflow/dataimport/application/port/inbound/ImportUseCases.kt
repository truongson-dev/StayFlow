package com.diid.stayflow.dataimport.application.port.inbound

import com.diid.stayflow.dataimport.application.command.ApplyImportCommand
import com.diid.stayflow.dataimport.application.command.DownloadReadFileCommand
import com.diid.stayflow.dataimport.application.command.PreviewImportCommand
import com.diid.stayflow.dataimport.application.query.DownloadImportTemplateQuery
import com.diid.stayflow.dataimport.application.result.ImportReportResult
import com.diid.stayflow.dataimport.application.result.ImportTemplateResult

/** The template workbook, prefilled with what the hotel already has. */
fun interface DownloadImportTemplateUseCase {
    fun execute(query: DownloadImportTemplateQuery): ImportTemplateResult
}

/** Reads the file and reports what an import would add, change or refuse, without saving anything. */
fun interface PreviewImportUseCase {
    fun execute(command: PreviewImportCommand): ImportReportResult
}

/** Imports the confirmed rows all together, or none of them. */
fun interface ApplyImportUseCase {
    fun execute(command: ApplyImportCommand): ImportReportResult
}

/** Gives back what a preview read as a file in the template's format, the cells to complete marked. */
fun interface DownloadReadFileUseCase {
    fun execute(command: DownloadReadFileCommand): ImportTemplateResult
}
