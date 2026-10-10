package com.diid.stayflow.analytic.adapter.inbound.web

import com.diid.stayflow.analytic.adapter.inbound.web.mapper.response
import com.diid.stayflow.analytic.adapter.inbound.web.request.AbandonGuestCheckoutAttemptRequest
import com.diid.stayflow.analytic.adapter.inbound.web.request.OpenProcessCaseRequest
import com.diid.stayflow.analytic.adapter.inbound.web.request.ProcessStepRequest
import com.diid.stayflow.analytic.application.command.AbandonGuestCheckoutAttemptCommand
import com.diid.stayflow.analytic.application.command.OpenProcessCaseCommand
import com.diid.stayflow.analytic.application.command.RecordProcessStepCommand
import com.diid.stayflow.analytic.application.port.inbound.AbandonGuestCheckoutAttemptUseCase
import com.diid.stayflow.analytic.application.port.inbound.OpenProcessCaseUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordProcessStepUseCase
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/analytic/accommodations/{accommodationId}/process-cases")
class ProcessStepController(
    private val open: OpenProcessCaseUseCase,
    private val step: RecordProcessStepUseCase,
    private val abandon: AbandonGuestCheckoutAttemptUseCase,
) {
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun open(
        @PathVariable accommodationId: String,
        @RequestBody body: OpenProcessCaseRequest,
    ) = open
        .execute(OpenProcessCaseCommand(accommodationId, body.processId, body.subject.type, body.subject.id))
        .response()

    @PostMapping("/{caseId}/steps")
    fun step(
        @PathVariable accommodationId: String,
        @PathVariable caseId: String,
        @RequestBody body: ProcessStepRequest,
    ) = step
        .execute(
            RecordProcessStepCommand(
                accommodationId,
                body.processId,
                caseId,
                body.elementId,
                body.lifecycle,
                body.next,
                body.clientSeq,
                body.clientElapsedMs,
            ),
        ).response()

    @PostMapping("/{caseId}/abandon")
    fun abandon(
        @PathVariable accommodationId: String,
        @PathVariable caseId: String,
        @RequestBody body: AbandonGuestCheckoutAttemptRequest,
    ) = abandon
        .execute(AbandonGuestCheckoutAttemptCommand(accommodationId, body.processId, caseId, body.reason, body.clientElapsedMs))
        .response()
}
