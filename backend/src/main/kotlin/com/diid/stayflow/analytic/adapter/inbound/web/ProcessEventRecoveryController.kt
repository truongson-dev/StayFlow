package com.diid.stayflow.analytic.adapter.inbound.web

import com.diid.stayflow.analytic.adapter.inbound.web.mapper.response
import com.diid.stayflow.analytic.adapter.inbound.web.request.RetryRejectedProcessEventRequest
import com.diid.stayflow.analytic.application.command.RetryRejectedProcessEventCommand
import com.diid.stayflow.analytic.application.port.inbound.ListRejectedProcessEventsUseCase
import com.diid.stayflow.analytic.application.port.inbound.RetryRejectedProcessEventUseCase
import com.diid.stayflow.analytic.application.query.ListRejectedProcessEventsQuery
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/analytic/accommodations/{accommodationId}/rejected-events")
class ProcessEventRecoveryController(
    private val list: ListRejectedProcessEventsUseCase,
    private val retry: RetryRejectedProcessEventUseCase,
) {
    @GetMapping fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) afterEventId: String?,
        @RequestParam(defaultValue = "50") limit: Int,
    ) = list.execute(ListRejectedProcessEventsQuery(accommodationId, afterEventId, limit)).map { it.response() }

    @PostMapping("/{eventId}/retry")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun retry(
        @PathVariable accommodationId: String,
        @PathVariable eventId: String,
        @RequestBody body: RetryRejectedProcessEventRequest,
    ) = retry.execute(RetryRejectedProcessEventCommand(accommodationId, eventId, body.expectedFailedAt, body.reason))
}
