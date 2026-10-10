package com.diid.stayflow.pmsautomation.application.service

import com.diid.stayflow.pmsautomation.application.command.RecipeSectionCommand
import com.diid.stayflow.pmsautomation.application.port.inbound.NavigationRecipeUseCase
import com.diid.stayflow.pmsautomation.application.port.outbound.NavigationAccess
import com.diid.stayflow.pmsautomation.application.result.NavigationActionResult
import com.diid.stayflow.pmsautomation.application.result.NavigationEdgeResult
import com.diid.stayflow.pmsautomation.application.result.NavigationNodeResult
import com.diid.stayflow.pmsautomation.application.result.NavigationRecipeResult
import com.diid.stayflow.pmsautomation.application.result.RecipeActionResult
import com.diid.stayflow.pmsautomation.application.result.RecipeSectionResult
import com.diid.stayflow.pmsautomation.domain.model.NavigationPurpose
import com.diid.stayflow.pmsautomation.domain.model.NavigationRecipe
import com.diid.stayflow.pmsautomation.domain.model.NavigationRun
import com.diid.stayflow.pmsautomation.domain.model.NavigationScope
import com.diid.stayflow.pmsautomation.domain.model.RecipeAction
import com.diid.stayflow.pmsautomation.domain.model.RecipeBody
import com.diid.stayflow.pmsautomation.domain.model.RecipeSection
import com.diid.stayflow.pmsautomation.domain.model.RecipeSectionName
import com.diid.stayflow.pmsautomation.domain.port.outbound.NavigationRepository

class NavigationRecipeService(
    private val access: NavigationAccess,
    private val store: NavigationRepository,
) : NavigationRecipeUseCase {
    override fun recipes(
        accommodationId: String,
        origin: String,
    ): List<NavigationRecipeResult> =
        // Whoever reads by the active recipe or onboards the PMS sees its recipes.
        store.recipes(NavigationScope(access.current(accommodationId).actor, origin)).map(::result)

    override fun draft(
        accommodationId: String,
        origin: String,
        sections: List<RecipeSectionCommand>,
    ): NavigationRecipeResult {
        val learned =
            sections.map { section ->
                RecipeSection(
                    RecipeSectionName.valueOf(section.name),
                    section.goal.trim(),
                    NavigationRun.expect(section.expect),
                    section.entry,
                    section.entryUrl,
                    section.screen,
                    section.read,
                    section.actions.map { RecipeAction(it.kind, it.locator) },
                )
            }
        val scope = NavigationScope(access.current(accommodationId).actorFor(NavigationPurpose.ONBOARD), origin)
        // An entry address is on this PMS origin, never elsewhere.
        require(learned.all { it.entryUrl.startsWith("$origin/") })
        return result(store.draft(scope, RecipeBody.of(learned, store.graph(scope))))
    }

    override fun confirm(
        accommodationId: String,
        origin: String,
        version: Int,
        hash: String,
    ): NavigationRecipeResult {
        require(version >= 1 && hash.matches(Regex("[0-9a-f]{64}")))
        val actor = access.current(accommodationId).actorFor(NavigationPurpose.ONBOARD)
        return result(store.confirm(NavigationScope(actor, origin), version, hash))
    }

    private fun result(recipe: NavigationRecipe): NavigationRecipeResult {
        val body = recipe.body
        return NavigationRecipeResult(
            recipe.version,
            recipe.status.name,
            body.hash(),
            body.sections.map { section ->
                RecipeSectionResult(
                    section.name.name,
                    section.goal,
                    section.expect,
                    section.entry,
                    section.entryUrl,
                    section.screen,
                    section.read,
                    section.actions.map { RecipeActionResult(it.kind, it.locator) },
                )
            },
            body.screens.map { NavigationNodeResult(it.screen.id, it.screen.route, it.screen.skeleton, it.description) },
            body.routes.map {
                NavigationEdgeResult(
                    it.source,
                    it.target,
                    NavigationActionResult(it.action.kind, it.action.frameId, it.action.ref, it.action.locator),
                )
            },
        )
    }
}
