package com.diid.stayflow.dataimport.adapter.inbound.web

import com.diid.stayflow.dataimport.adapter.inbound.web.mapper.command
import com.diid.stayflow.dataimport.adapter.inbound.web.mapper.response
import com.diid.stayflow.dataimport.adapter.inbound.web.response.ApplyImportRequest
import com.diid.stayflow.dataimport.adapter.inbound.web.response.DownloadReadFileRequest
import com.diid.stayflow.dataimport.application.command.ImportSource
import com.diid.stayflow.dataimport.application.command.PreviewImportCommand
import com.diid.stayflow.dataimport.application.port.inbound.ApplyImportUseCase
import com.diid.stayflow.dataimport.application.port.inbound.DownloadImportTemplateUseCase
import com.diid.stayflow.dataimport.application.port.inbound.DownloadReadFileUseCase
import com.diid.stayflow.dataimport.application.port.inbound.PreviewImportUseCase
import com.diid.stayflow.dataimport.application.query.DownloadImportTemplateQuery
import com.diid.stayflow.dataimport.application.result.DataImportOperationException
import com.diid.stayflow.dataimport.application.result.DataImportOperationFailureKind
import com.diid.stayflow.dataimport.application.result.ImportTemplateResult
import org.springframework.http.ContentDisposition
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile

@RestController
@RequestMapping("/api/dataimport/accommodations/{accommodationId}")
class DataImportController(
    private val template: DownloadImportTemplateUseCase,
    private val preview: PreviewImportUseCase,
    private val apply: ApplyImportUseCase,
    private val readFile: DownloadReadFileUseCase,
) {
    @GetMapping("/template")
    fun template(
        @PathVariable accommodationId: String,
    ) = workbook(template.execute(DownloadImportTemplateQuery(accommodationId)))

    @PostMapping("/preview", consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
    fun preview(
        @PathVariable accommodationId: String,
        @RequestParam source: ImportSource,
        @RequestParam(required = false) file: MultipartFile?,
    ) = preview
        .execute(PreviewImportCommand(accommodationId, source, (file?.takeUnless { it.isEmpty } ?: missingFile()).inputStream))
        .response()

    @PostMapping("/apply")
    fun apply(
        @PathVariable accommodationId: String,
        @RequestBody request: ApplyImportRequest,
    ) = apply.execute(request.command(accommodationId)).response()

    /** What a preview read, as a file in the template's format; the client sends the rows because nothing is kept. */
    @PostMapping("/read-file")
    fun readFile(
        @PathVariable accommodationId: String,
        @RequestBody request: DownloadReadFileRequest,
    ) = workbook(readFile.execute(request.command(accommodationId)))

    private fun workbook(file: ImportTemplateResult): ResponseEntity<ByteArray> =
        ResponseEntity
            .ok()
            .contentType(MediaType.parseMediaType(XLSX))
            .header(
                HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition
                    .attachment()
                    .filename(file.fileName)
                    .build()
                    .toString(),
            ).body(file.content)

    private fun missingFile(): Nothing =
        throw DataImportOperationException("DATA_IMPORT_FILE_REQUIRED", DataImportOperationFailureKind.INVALID_INPUT, "A file is required")

    private companion object {
        const val XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    }
}
