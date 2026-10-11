package com.diid.stayflow.analytic.adapter.inbound.web

import com.diid.stayflow.analytic.adapter.inbound.web.mapper.response
import com.diid.stayflow.analytic.application.port.inbound.ReadProcessWorkforceUseCase
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/analytic/accommodations/{accommodationId}/process-maps/{processId}")
class ProcessWorkforceController(
    private val workforce: ReadProcessWorkforceUseCase,
) {
    @GetMapping("/workforce")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable processId: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
        @RequestParam(required = false) onDuty: Boolean?,
    ) = ResponseEntity
        .ok()
        .cacheControl(CacheControl.noStore())
        .body(workforce.read(accommodationId, processId, page, size, onDuty).response())
}
