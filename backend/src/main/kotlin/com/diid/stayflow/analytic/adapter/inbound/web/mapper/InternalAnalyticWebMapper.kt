package com.diid.stayflow.analytic.adapter.inbound.web.mapper

import com.diid.stayflow.analytic.adapter.inbound.web.request.BottleneckAlertRequest
import com.diid.stayflow.analytic.adapter.inbound.web.response.BpmnProcessDefinitionResponse
import com.diid.stayflow.analytic.application.command.ReceiveBottleneckAlertCommand
import com.diid.stayflow.analytic.application.result.BpmnProcessDefinitionResult

internal fun BpmnProcessDefinitionResult.response() = BpmnProcessDefinitionResponse(processId, processVersion, name, description, bpmnXml)

internal fun BottleneckAlertRequest.command(accessToken: String?) =
    ReceiveBottleneckAlertCommand(accessToken, episodeId, source, tenantId, processId, processVersion, status, attentionCount)
