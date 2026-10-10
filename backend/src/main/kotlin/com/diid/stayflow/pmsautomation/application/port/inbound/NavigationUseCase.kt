package com.diid.stayflow.pmsautomation.application.port.inbound

import com.diid.stayflow.pmsautomation.application.command.NavigationDecisionCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationEvidenceCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationInterruptionCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationLearnCommand
import com.diid.stayflow.pmsautomation.application.result.NavigationDecisionResult
import com.diid.stayflow.pmsautomation.application.result.NavigationDescriptionResult
import com.diid.stayflow.pmsautomation.application.result.NavigationEdgeResult
import com.diid.stayflow.pmsautomation.application.result.NavigationGraphResult
import com.diid.stayflow.pmsautomation.application.result.NavigationNodeResult
import com.diid.stayflow.pmsautomation.application.result.NavigationRunResult

interface NavigationUseCase {
    fun start(
        accommodationId: String,
        origin: String,
        goal: String,
        expect: List<String>,
        requestId: String,
        recipe: Int? = null,
    ): NavigationRunResult

    fun graph(
        accommodationId: String,
        runId: String,
    ): NavigationGraphResult

    fun describe(
        accommodationId: String,
        runId: String,
        command: NavigationEvidenceCommand,
        previous: String?,
    ): NavigationDescriptionResult

    fun decide(
        accommodationId: String,
        runId: String,
        command: NavigationDecisionCommand,
    ): NavigationDecisionResult

    fun learn(
        accommodationId: String,
        runId: String,
        command: NavigationLearnCommand,
    ): NavigationEdgeResult

    fun finish(
        accommodationId: String,
        runId: String,
        outcome: String,
        interruptions: List<NavigationInterruptionCommand>,
    )
}
