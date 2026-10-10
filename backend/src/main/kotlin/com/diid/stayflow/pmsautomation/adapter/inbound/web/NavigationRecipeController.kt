package com.diid.stayflow.pmsautomation.adapter.inbound.web

import com.diid.stayflow.pmsautomation.adapter.inbound.web.mapper.NavigationWebMapper
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.ConfirmRecipeRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.DraftRecipeRequest
import com.diid.stayflow.pmsautomation.application.port.inbound.NavigationRecipeUseCase
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/pms-automation/accommodations/{accommodationId}/recipes")
@ConditionalOnProperty(name = ["stayflow.pmsautomation.enabled"], havingValue = "true")
class NavigationRecipeController(
    private val recipes: NavigationRecipeUseCase,
    private val mapper: NavigationWebMapper,
) {
    @GetMapping
    fun recipes(
        @PathVariable accommodationId: String,
        @RequestParam origin: String,
    ) = recipes.recipes(accommodationId, origin).map(mapper::response)

    @PostMapping
    fun draft(
        @PathVariable accommodationId: String,
        @RequestBody request: DraftRecipeRequest,
    ) = recipes.draft(accommodationId, request.origin, mapper.sections(request.sections)).let(mapper::response)

    @PostMapping("/{version}/confirm")
    fun confirm(
        @PathVariable accommodationId: String,
        @PathVariable version: Int,
        @RequestBody request: ConfirmRecipeRequest,
    ) = recipes.confirm(accommodationId, request.origin, version, request.hash).let(mapper::response)
}
