package com.diid.stayflow.analytic.adapter.inbound.web

import com.diid.stayflow.analytic.application.command.ProcessStandardMode
import com.diid.stayflow.analytic.application.command.UpdateProcessStandardCommand
import com.diid.stayflow.analytic.application.port.inbound.UpdateProcessStandardUseCase
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

data class ProcessStandardRequest(
    val processVersion: Int,
    val elementId: String,
    val metricType: String,
    val mode: ProcessStandardMode,
    val manualSeconds: Int? = null,
)

@RestController
@RequestMapping("/api/analytic/accommodations/{accommodationId}")
class ProcessStandardController(
    private val standards: UpdateProcessStandardUseCase,
) {
    @PutMapping("/process-maps/{processId}/standards")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable processId: String,
        @RequestBody request: ProcessStandardRequest,
    ): ResponseEntity<Void> {
        standards.update(
            UpdateProcessStandardCommand(
                accommodationId,
                processId,
                request.processVersion,
                request.elementId,
                request.metricType,
                request.mode,
                request.manualSeconds,
            ),
        )
        return ResponseEntity.noContent().build()
    }
}
