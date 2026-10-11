package com.diid.stayflow.pmsautomation.adapter.outbound.persistence

import com.diid.stayflow.pmsautomation.domain.model.NavigationAction
import com.diid.stayflow.pmsautomation.domain.model.NavigationEdge
import com.diid.stayflow.pmsautomation.domain.model.NavigationNode
import com.diid.stayflow.pmsautomation.domain.model.NavigationScreen
import com.diid.stayflow.pmsautomation.domain.model.RecipeAction
import com.diid.stayflow.pmsautomation.domain.model.RecipeBody
import com.diid.stayflow.pmsautomation.domain.model.RecipeSection
import com.diid.stayflow.pmsautomation.domain.model.RecipeSectionName

/** The stored form of a recipe body (`pmsautomation_recipes.body`); reading it validates the recipe again. */
internal data class RecipeDocument(
    val sections: List<SectionDocument>,
    val screens: List<ScreenDocument>,
    val routes: List<RouteDocument>,
) {
    data class ActionDocument(
        val kind: String,
        val locator: String,
    )

    data class SectionDocument(
        val name: String,
        val goal: String,
        val expect: List<String>,
        val entry: String,
        val entryUrl: String,
        val screen: String,
        val read: String,
        val actions: List<ActionDocument>,
    )

    data class ScreenDocument(
        val id: String,
        val route: String,
        val skeleton: List<String>,
        val description: String,
    )

    data class RouteDocument(
        val source: String,
        val target: String,
        val kind: String,
        val frameId: Int,
        val ref: String,
        val locator: String,
    )

    fun body() =
        RecipeBody(
            sections.map { section ->
                RecipeSection(
                    RecipeSectionName.valueOf(section.name),
                    section.goal,
                    section.expect,
                    section.entry,
                    section.entryUrl,
                    section.screen,
                    section.read,
                    section.actions.map { RecipeAction(it.kind, it.locator) },
                )
            },
            screens.map { NavigationNode(NavigationScreen(it.id, it.route, it.skeleton), it.description) },
            routes.map { NavigationEdge(it.source, it.target, NavigationAction(it.kind, it.frameId, it.ref, it.locator)) },
        )

    companion object {
        fun of(body: RecipeBody) =
            RecipeDocument(
                body.sections.map { section ->
                    SectionDocument(
                        section.name.name,
                        section.goal,
                        section.expect,
                        section.entry,
                        section.entryUrl,
                        section.screen,
                        section.read,
                        section.actions.map { ActionDocument(it.kind, it.locator) },
                    )
                },
                body.screens.map { ScreenDocument(it.screen.id, it.screen.route, it.screen.skeleton, it.description) },
                body.routes.map {
                    RouteDocument(it.source, it.target, it.action.kind, it.action.frameId, it.action.ref, requireNotNull(it.action.locator))
                },
            )
    }
}
