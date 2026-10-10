package com.diid.stayflow.pmsautomation.adapter.inbound.web

import com.diid.stayflow.pmsautomation.adapter.inbound.web.mapper.NavigationWebMapper
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.DecideNavigationRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.DescribeNavigationRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.FinishNavigationRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.LearnNavigationRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.StartNavigationRequest
import com.diid.stayflow.pmsautomation.application.port.inbound.NavigationUseCase
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/pms-automation/accommodations/{accommodationId}/runs")
@ConditionalOnProperty(name = ["stayflow.pmsautomation.enabled"], havingValue = "true")
class NavigationController(
    private val navigation: NavigationUseCase,
    private val mapper: NavigationWebMapper,
) {
    @PostMapping fun start(
        @PathVariable accommodationId: String,
        @RequestBody request: StartNavigationRequest,
    ) = navigation
        .start(accommodationId, request.origin, request.goal, request.expect, request.requestId, request.recipe)
        .let(mapper::response)

    @GetMapping("/{runId}/graph")
    fun graph(
        @PathVariable accommodationId: String,
        @PathVariable runId: String,
    ) = navigation.graph(accommodationId, runId).let(mapper::response)

    @PostMapping("/{runId}/nodes")
    fun describe(
        @PathVariable accommodationId: String,
        @PathVariable runId: String,
        @RequestBody request: DescribeNavigationRequest,
    ) = navigation.describe(accommodationId, runId, mapper.evidence(request.evidence), request.previous).let(mapper::response)

    @PostMapping("/{runId}/decisions")
    fun decide(
        @PathVariable accommodationId: String,
        @PathVariable runId: String,
        @RequestBody request: DecideNavigationRequest,
    ) = navigation.decide(accommodationId, runId, mapper.question(request)).let(mapper::response)

    @PostMapping("/{runId}/transitions")
    fun learn(
        @PathVariable accommodationId: String,
        @PathVariable runId: String,
        @RequestBody request: LearnNavigationRequest,
    ) = navigation.learn(accommodationId, runId, mapper.learn(request)).let(mapper::response)

    @PostMapping("/{runId}/finish")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun finish(
        @PathVariable accommodationId: String,
        @PathVariable runId: String,
        @RequestBody request: FinishNavigationRequest,
    ) = navigation.finish(accommodationId, runId, request.outcome, mapper.interruptions(request))
}
