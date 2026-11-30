package com.diid.stayflow.analytic.adapter.inbound.web

import com.diid.stayflow.analytic.adapter.inbound.web.mapper.command
import com.diid.stayflow.analytic.adapter.inbound.web.mapper.response
import com.diid.stayflow.analytic.adapter.inbound.web.request.BottleneckAlertRequest
import com.diid.stayflow.analytic.application.port.inbound.ReadBpmnProcessDefinitionUseCase
import com.diid.stayflow.analytic.application.port.inbound.ReceiveBottleneckAlertUseCase
import com.diid.stayflow.analytic.application.query.ReadBpmnProcessDefinitionQuery
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/** Service-to-service routes for DiFlow. Reads are unauthenticated, so infrastructure keeps the internal prefix off the internet; an alert must carry DiFlow's alert token. */
@RestController
@RequestMapping("/internal/analytic")
class InternalAnalyticController(
    private val readBpmnProcessDefinition: ReadBpmnProcessDefinitionUseCase,
    private val receiveBottleneckAlert: ReceiveBottleneckAlertUseCase,
) {
    @GetMapping("/bpmn-processes/{processId}/versions/{version}")
    fun bpmnProcessDefinition(
        @PathVariable processId: String,
        @PathVariable version: Int,
    ) = readBpmnProcessDefinition
        .execute(ReadBpmnProcessDefinitionQuery(processId, version))
        .response()

    /** Any 2xx tells DiFlow the episode is handled, a repeated one included. */
    @PostMapping("/bottleneck-alerts")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    fun bottleneckAlert(
        @RequestHeader("Authorization", required = false) authorization: String?,
        @RequestBody body: BottleneckAlertRequest,
    ) = receiveBottleneckAlert.execute(body.command(bearerToken(authorization)))

    /** The Bearer scheme is case-insensitive (RFC 9110). */
    private fun bearerToken(authorization: String?) =
        authorization?.takeIf { it.regionMatches(0, "Bearer ", 0, 7, ignoreCase = true) }?.substring(7)
}
