package com.diid.stayflow.pmsautomation

import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailure
import com.diid.stayflow.pmsautomation.domain.model.NavigationAction
import com.diid.stayflow.pmsautomation.domain.model.NavigationAnswer
import com.diid.stayflow.pmsautomation.domain.model.NavigationCandidate
import com.diid.stayflow.pmsautomation.domain.model.NavigationChoice
import com.diid.stayflow.pmsautomation.domain.model.NavigationDecisionKind
import com.diid.stayflow.pmsautomation.domain.model.NavigationEdge
import com.diid.stayflow.pmsautomation.domain.model.NavigationEvidence
import com.diid.stayflow.pmsautomation.domain.model.NavigationGraph
import com.diid.stayflow.pmsautomation.domain.model.NavigationNode
import com.diid.stayflow.pmsautomation.domain.model.NavigationQuestion
import com.diid.stayflow.pmsautomation.domain.model.NavigationScreen
import com.diid.stayflow.pmsautomation.domain.model.RecipeAction
import com.diid.stayflow.pmsautomation.domain.model.RecipeBody
import com.diid.stayflow.pmsautomation.domain.model.RecipeDrift
import com.diid.stayflow.pmsautomation.domain.model.RecipeSection
import com.diid.stayflow.pmsautomation.domain.model.RecipeSectionName
import com.diid.stayflow.pmsautomation.domain.model.navigationHash
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class NavigationRecipeTest {
    private fun id(name: String) = navigationHash("screen:$name")

    private fun node(name: String) = NavigationNode(NavigationScreen(id(name), "/$name", listOf("heading1:$name")), name)

    private fun locator(name: String) = """{"role":"button","strategies":[["name","button","$name"]],"version":"target-v2"}"""

    private fun click(name: String) = NavigationAction(frameId = 0, ref = "e1", locator = locator(name))

    private fun edge(
        from: String,
        to: String,
        name: String = to,
    ) = NavigationEdge(id(from), id(to), click(name))

    private fun page(
        name: String,
        state: String = name,
    ) = NavigationEvidence(navigationHash(state), state, listOf(NavigationCandidate(0, "e1", "button", name)), node(name).screen)

    /** The drift [settle] stops a recipe run with. */
    private fun drift(settle: () -> Any): RecipeDrift {
        val failure = assertThrows(NavigationFailure::class.java) { settle() }
        assertEquals("NAVIGATION_RECIPE_DRIFT", failure.code)
        return RecipeDrift.valueOf(failure.reason!!)
    }

    private val next = RecipeAction("CLICK", locator("Next"))
    private val rooms =
        RecipeSection(
            RecipeSectionName.ROOMS,
            "Open rooms",
            listOf("Tên phòng"),
            id("Home"),
            "https://pms.example.test/Home",
            id("Rooms"),
            """{"columns":{}}""",
            listOf(next),
        )
    private val graph =
        NavigationGraph(
            listOf("Home", "Menu", "Types", "Rooms", "Other").map(::node),
            listOf(
                edge("Home", "Menu"),
                edge("Menu", "Types"),
                edge("Types", "Rooms"),
                edge("Menu", "Rooms", "Rooms now"),
                edge("Menu", "Rooms", "Rooms before"),
                edge("Home", "Other"),
            ),
        )

    private fun question(
        kind: NavigationDecisionKind,
        source: NavigationEvidence,
        action: NavigationAction? = null,
        target: NavigationEvidence? = null,
        choices: List<String> = emptyList(),
    ) = NavigationQuestion("q", kind, source, target, action, choices.map { NavigationChoice(it, it) }, "observed")

    @Test fun `a recipe copies the shortest learned route and the screens it passes, the most recent edge first`() {
        val body = RecipeBody.of(listOf(rooms), graph)
        assertEquals(listOf(edge("Home", "Menu"), edge("Menu", "Rooms", "Rooms now")), body.routes)
        assertEquals(listOf(id("Home"), id("Rooms"), id("Menu")), body.screens.map { it.screen.id })
        assertThrows(NavigationFailure::class.java) {
            RecipeBody.of(listOf(rooms.copy(entry = id("Rooms"), entryUrl = "https://pms.example.test/Rooms", screen = id("Home"))), graph)
        }
        // The entry address must show the entry screen's route.
        assertThrows(IllegalArgumentException::class.java) {
            RecipeBody.of(listOf(rooms.copy(entryUrl = "https://pms.example.test/Menu")), graph)
        }
        assertThrows(IllegalArgumentException::class.java) { rooms.copy(entryUrl = "https://pms.example.test/Home?id=1") }
        // Content changes change the hash a person confirms.
        assertNotEquals(body.hash(), RecipeBody.of(listOf(rooms.copy(read = "{}")), graph).hash())
        assertEquals(body.hash(), RecipeBody.of(listOf(rooms), graph).hash())
    }

    @Test fun `a recipe answers its own route and refuses everything else as drift`() {
        val body = RecipeBody.of(listOf(rooms), graph)
        val yes = NavigationAnswer("YES", 1.0)
        assertEquals(NavigationAnswer("NO", 1.0), body.settle(rooms, question(NavigationDecisionKind.GOAL, page("Home"))))
        assertEquals(yes, body.settle(rooms, question(NavigationDecisionKind.GOAL, page("Rooms"))))
        assertEquals(RecipeDrift.SCREEN_UNKNOWN, drift { body.settle(rooms, question(NavigationDecisionKind.GOAL, page("Other"))) })
        assertEquals(yes, body.settle(rooms, question(NavigationDecisionKind.GUARD, page("Home"), click("Menu"))))
        // A learned action off the recipe's route, or a route action from another screen, is not approved.
        assertEquals(
            RecipeDrift.ACTION_UNKNOWN,
            drift { body.settle(rooms, question(NavigationDecisionKind.GUARD, page("Home"), click("Other"))) },
        )
        assertEquals(
            RecipeDrift.ACTION_UNKNOWN,
            drift { body.settle(rooms, question(NavigationDecisionKind.GUARD, page("Menu"), click("Menu"))) },
        )
        val judged = { from: String, action: NavigationAction, to: NavigationEvidence ->
            body.settle(rooms, question(NavigationDecisionKind.JUDGE, page(from), action, to))
        }
        assertEquals(NavigationAnswer("VALID", 1.0), judged("Home", click("Menu"), page("Menu")))
        assertEquals(RecipeDrift.SCREEN_UNKNOWN, drift { judged("Home", click("Menu"), page("Other")) })
        assertEquals(RecipeDrift.ARRIVAL_UNEXPECTED, drift { judged("Home", click("Menu"), page("Rooms")) })
        // The next page stays on the section's screen, with other rows.
        val nextPage = click("Next")
        assertEquals(yes, body.settle(rooms, question(NavigationDecisionKind.GUARD, page("Rooms"), nextPage)))
        assertEquals(NavigationAnswer("VALID", 1.0), judged("Rooms", nextPage, page("Rooms", "page 2")))
        assertEquals(RecipeDrift.ARRIVAL_UNEXPECTED, drift { judged("Rooms", nextPage, page("Menu")) })
        assertEquals(
            RecipeDrift.ACTION_UNKNOWN,
            drift { body.settle(rooms, question(NavigationDecisionKind.GUARD, page("Home"), nextPage)) },
        )
        assertEquals(RecipeDrift.DECISION_UNEXPECTED, drift { body.settle(rooms, question(NavigationDecisionKind.EXPLORE, page("Home"))) })
        // The run heads for the section's screen when it is offered, and only from a screen of the recipe.
        val offered = listOf(id("Home"), id("Menu"), id("Rooms"))
        val frontier = { from: String, choices: List<String> ->
            body.settle(rooms, question(NavigationDecisionKind.FRONTIER, page(from), choices = choices))
        }
        assertEquals(NavigationAnswer(id("Rooms"), 1.0), frontier("Home", offered))
        assertEquals(RecipeDrift.DECISION_UNEXPECTED, drift { frontier("Home", offered.dropLast(1)) })
        assertEquals(RecipeDrift.SCREEN_UNKNOWN, drift { frontier("Other", offered) })
    }

    @Test fun `a recipe's sections are distinct and its screens and routes are its own`() {
        val body = RecipeBody.of(listOf(rooms), graph)
        assertThrows(IllegalArgumentException::class.java) { body.copy(sections = listOf(rooms, rooms)) }
        assertThrows(IllegalArgumentException::class.java) { body.copy(screens = body.screens.drop(1)) }
        assertThrows(IllegalArgumentException::class.java) { body.copy(routes = body.routes.drop(1)) }
        assertThrows(IllegalArgumentException::class.java) { rooms.copy(read = "x".repeat(RecipeSection.MAX_READ_CHARS + 1)) }
        assertThrows(IllegalArgumentException::class.java) {
            rooms.copy(actions = List(RecipeSection.MAX_ACTIONS + 1) { next.copy(locator = locator("$it")) })
        }
    }
}
