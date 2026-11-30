package com.diid.stayflow.pmsautomation

import com.diid.stayflow.pmsautomation.adapter.inbound.web.mapper.NavigationWebMapper
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.DecideNavigationRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.FinishNavigationRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.NavigationActionRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.NavigationAncestorRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.NavigationCandidateRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.NavigationEvidenceRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.NavigationInterruptionRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.NavigationScreenRequest
import com.diid.stayflow.pmsautomation.adapter.outbound.ai.JevNavigationModel
import com.diid.stayflow.pmsautomation.adapter.outbound.ai.NavigationPrivacy
import com.diid.stayflow.pmsautomation.adapter.outbound.ai.OpenRouterNavigationDescriptionModel
import com.diid.stayflow.pmsautomation.application.command.NavigationScreenCommand
import com.diid.stayflow.pmsautomation.domain.model.CandidateAncestor
import com.diid.stayflow.pmsautomation.domain.model.GuardBar
import com.diid.stayflow.pmsautomation.domain.model.NavigationAction
import com.diid.stayflow.pmsautomation.domain.model.NavigationActor
import com.diid.stayflow.pmsautomation.domain.model.NavigationCandidate
import com.diid.stayflow.pmsautomation.domain.model.NavigationChoice
import com.diid.stayflow.pmsautomation.domain.model.NavigationDecisionKind
import com.diid.stayflow.pmsautomation.domain.model.NavigationEvidence
import com.diid.stayflow.pmsautomation.domain.model.NavigationInterruption
import com.diid.stayflow.pmsautomation.domain.model.NavigationLimits
import com.diid.stayflow.pmsautomation.domain.model.NavigationQuestion
import com.diid.stayflow.pmsautomation.domain.model.NavigationSafety
import com.diid.stayflow.pmsautomation.domain.model.NavigationScope
import com.diid.stayflow.pmsautomation.domain.model.NavigationScreen
import com.diid.stayflow.pmsautomation.domain.model.NavigationTarget
import com.diid.stayflow.pmsautomation.domain.model.RecipeField
import com.diid.stayflow.pmsautomation.domain.model.ScreenElement
import com.diid.stayflow.pmsautomation.domain.model.ScreenFrame
import com.diid.stayflow.pmsautomation.domain.model.navigationHash
import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterChat
import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterSystemOne
import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterTask
import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterUsage
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.ai.chat.messages.AssistantMessage
import org.springframework.ai.chat.model.ChatResponse
import org.springframework.ai.chat.model.Generation

class NavigationModelTest {
    private val mapper = ObjectMapper()
    private val canonical = """{"version":"aria-ref-v1","frames":[{"frameId":0,"tree":[{"role":"button","name":"Rooms","ref":"e1"}]}]}"""
    private val evidence =
        NavigationEvidence(
            navigationHash(canonical),
            canonical,
            listOf(NavigationCandidate(0, "e1", "button", "Rooms")),
            NavigationScreen("a".repeat(64), "/", emptyList()),
        )

    // Same observation as the Extension's cross-language vector (sync-pms/navigation/navigation.test.ts).
    private val snapshot =
        """{"frames":[{"frameId":0,"tree":[{"level":1,"name":"Phòng (12)","role":"heading"},""" +
            """{"name":"Đang sử dụng (3)","ref":"e1","role":"tab","selected":true},""" +
            """{"hovered":true,"name":"Trống","ref":"e2","role":"tab"},""" +
            """{"name":"Đã lưu","role":"alert"},{"children":[{"level":3,"name":"Khách","role":"heading"},""" +
            """{"name":"Đóng","role":"button"}],"name":"Chi tiết","role":"dialog"},""" +
            """{"name":"Trình duyệt đang chặn thông báo","role":"alertdialog"}],""" +
            """"url":"https://pms.example/shop-12/p/rooms#/list"}],"version":"aria-semantic-v3"}"""
    private val semantic = snapshot.replace("\"ref\":\"e1\",", "").replace("\"ref\":\"e2\",", "").replace("\"frameId\":0,", "")
    private val vectorScreen =
        NavigationScreenRequest(
            "17502e127656c9bce39c4654d5c3554da7c981f95751a4d19afa90c5e7c4c802",
            "/:id/p/rooms#/list",
            listOf(
                "dialog>dialog:chi tiết",
                "heading1:phòng",
                "hover:tab:trống",
                "selected-tab:đang sử dụng",
                "tab:trống",
                "tab:đang sử dụng",
            ),
        )
    private val used = NavigationCandidateRequest(0, "e1", "tab", "Đang sử dụng (3)", attributes = mapOf("id" to "tab-used"))
    private val empty = NavigationCandidateRequest(0, "e2", "tab", "Trống", selector = listOf("#empty"))
    private val vector = NavigationEvidenceRequest(navigationHash(semantic), semantic, listOf(used, empty), vectorScreen, snapshot)

    private fun guard(
        locator: String,
        ref: String = "e1",
    ) = DecideNavigationRequest("guard", "GUARD", vector, action = NavigationActionRequest("CLICK", 0, ref, locator), context = "Observed")

    @Test fun `a run's budget per record listed stays within a ceiling no lower than the fixed allowance`() {
        assertEquals(400, NavigationLimits().maxRunSteps)
        // The server holds a run to the model calls of its ceiling: 300 for 80 steps, so 1500 for 400.
        assertEquals(1500, NavigationLimits().maxRunModelCalls)
        assertEquals(4, NavigationLimits(maxSteps = 3, maxModelCalls = 1, maxRunSteps = 10).maxRunModelCalls)
        assertEquals(80, NavigationLimits(recordSteps = 0, maxRunSteps = 80).maxRunSteps)
        assertThrows(IllegalArgumentException::class.java) { NavigationLimits(maxRunSteps = 79) }
        assertThrows(IllegalArgumentException::class.java) { NavigationLimits(maxRunSteps = 2001) }
        assertThrows(IllegalArgumentException::class.java) { NavigationLimits(recordSteps = 11) }
    }

    @Test fun `usage preserves provider counts and billed cost without estimating missing fields`() {
        val jev =
            OpenRouterUsage.from(
                mapper.readTree("""{"model":"typesafe/jev-1.13","usage":{"input_tokens":125,"output_tokens":4,"cost":0.00002}}"""),
            )
        assertEquals(125L, jev.inputTokens)
        assertEquals(4L, jev.outputTokens)
        assertEquals(java.math.BigDecimal("0.00002"), jev.costUsd?.stripTrailingZeros())
        val chat =
            OpenRouterUsage.from(
                mapper.readTree("""{"model":"deepseek/model","usage":{"prompt_tokens":250,"completion_tokens":50}}"""),
            )
        assertEquals(250L, chat.inputTokens)
        assertEquals(50L, chat.outputTokens)
        assertEquals(null, chat.costUsd)
        assertEquals(OpenRouterUsage(null, null, null, null), OpenRouterUsage.from(mapper.readTree("{}")))
    }

    @Test fun `description supplies screen context through the shared chat client`() {
        val model =
            OpenRouterNavigationDescriptionModel(
                OpenRouterChat { task, prompt ->
                    assertEquals(OpenRouterTask.PMS_DESCRIPTION, task)
                    assertEquals("deepseek/deepseek-v4.1-flash-1017", prompt.options?.model)
                    assertTrue(
                        prompt.instructions[0]
                            .text
                            .orEmpty()
                            .contains("an open menu or dialog"),
                    )
                    assertTrue(
                        prompt.instructions[0]
                            .text
                            .orEmpty()
                            .contains("differences supported by the current snapshot"),
                    )
                    assertTrue(
                        prompt.instructions[1]
                            .text
                            .orEmpty()
                            .contains(evidence.canonical),
                    )
                    ChatResponse(listOf(Generation(AssistantMessage("Danh sách phòng"))))
                },
                "deepseek/deepseek-v4.1-flash-1017",
            )
        assertEquals("Danh sách phòng", model.describe(evidence, null))
    }

    private fun question(kind: NavigationDecisionKind) =
        NavigationQuestion(
            "request",
            kind,
            evidence,
            if (kind ==
                NavigationDecisionKind.JUDGE
            ) {
                evidence
            } else {
                null
            },
            NavigationAction(frameId = 0, ref = "e1"),
            listOf(NavigationChoice("0:e1", "Rooms")),
            "masked observed context",
        )

    @Test fun `guard uses explicit allowed blocked and uncertain choices at the calibrated approval threshold`() {
        var probability = 0.75
        var choice = "YES"
        val model =
            JevNavigationModel(
                OpenRouterSystemOne { _, model, body ->
                    assertEquals("fixture-model", model)
                    val request = mapper.valueToTree<com.fasterxml.jackson.databind.JsonNode>(body)
                    assertEquals(
                        "choice",
                        request
                            .path("questions")
                            .path("decision")
                            .path("type")
                            .asText(),
                    )
                    val instructions =
                        request
                            .path("questions")
                            .path("decision")
                            .path("instructions")
                            .asText()
                    assertTrue(instructions.contains("opening that screen is separate from executing those operations"))
                    assertTrue(instructions.contains("controls whose function cannot be established are not approved"))
                    // The element's meaning only: no ref, selector or attributes reach the provider.
                    assertEquals(
                        mapper.readTree("""{"role":"button","name":"Rooms","text":"","url":"","ancestors":[]}"""),
                        request.path("state").path("actionElement"),
                    )
                    assertEquals(mapper.readTree("""{"kind":"CLICK","frameId":0,"ref":"e1"}"""), request.path("state").path("action"))
                    mapper.readTree(
                        """{"answers":{"decision":{"type":"choice","choice":"$choice","probabilities":{"$choice":$probability}}}}""",
                    )
                },
                "fixture-model",
            )
        assertEquals("UNCERTAIN", model.decide("Goal", emptyList(), question(NavigationDecisionKind.GUARD), GuardBar.CLICK).answer)
        probability = 0.89
        assertEquals("UNCERTAIN", model.decide("Goal", emptyList(), question(NavigationDecisionKind.GUARD), GuardBar.CLICK).answer)
        probability = 0.90
        assertEquals("YES", model.decide("Goal", emptyList(), question(NavigationDecisionKind.GUARD), GuardBar.CLICK).answer)
        probability = 0.99
        assertEquals("YES", model.decide("Goal", emptyList(), question(NavigationDecisionKind.GUARD), GuardBar.CLICK).answer)
        choice = "NO"
        assertEquals("NO", model.decide("Goal", emptyList(), question(NavigationDecisionKind.GUARD), GuardBar.CLICK).answer)
        choice = "UNCERTAIN"
        assertEquals("UNCERTAIN", model.decide("Goal", emptyList(), question(NavigationDecisionKind.GUARD), GuardBar.CLICK).answer)
        probability = 1.2
        assertThrows(IllegalArgumentException::class.java) {
            model.decide("Goal", emptyList(), question(NavigationDecisionKind.GUARD), GuardBar.CLICK)
        }
    }

    @Test fun `an interruption is a fixed code on a page hash and an action key, never text`() {
        val hash = "a".repeat(64)
        for (reason in NavigationInterruption.STALE_REASONS) {
            assertEquals(reason, NavigationInterruption("STALE_AFTER_GUARD", reason, hash, "CLICK:0:e1").reason)
        }
        assertEquals(
            "NAVIGATION_TARGET_COVERED",
            NavigationInterruption("EXECUTION_FAILED", "NAVIGATION_TARGET_COVERED", hash, "HOVER:2:f1e3").reason,
        )
        assertEquals("UNKNOWN", NavigationInterruption("EXECUTION_FAILED", "UNKNOWN", hash, "CLICK:0:e1").reason)
        for (
        (kind, reason) in
        listOf(
            "STALE_AFTER_GUARD" to "NAVIGATION_TARGET_COVERED",
            "STALE_AFTER_GUARD" to "UNKNOWN",
            "EXECUTION_FAILED" to "SCREEN_CHANGED",
            "EXECUTION_FAILED" to "Click intercepted by guest",
            "EXECUTION_FAILED" to "NAVIGATION_" + "X".repeat(57),
            "OTHER" to "UNKNOWN",
        )
        ) {
            assertThrows(IllegalArgumentException::class.java) { NavigationInterruption(kind, reason, hash, "CLICK:0:e1") }
        }
        for (source in listOf("", "A".repeat(64), "a".repeat(63))) {
            assertThrows(
                IllegalArgumentException::class.java,
            ) { NavigationInterruption("EXECUTION_FAILED", "UNKNOWN", source, "CLICK:0:e1") }
        }
        for (action in listOf("", "e1", "CLICK:e1", "TAP:0:e1", "CLICK:-1:e1", "CLICK:0:button Save")) {
            assertThrows(IllegalArgumentException::class.java) { NavigationInterruption("EXECUTION_FAILED", "UNKNOWN", hash, action) }
        }
    }

    @Test fun `a finish request carries at most fifty interruptions`() {
        val web = NavigationWebMapper(mapper)
        val one = NavigationInterruptionRequest("EXECUTION_FAILED", "UNKNOWN", "a".repeat(64), "CLICK:0:e1")
        assertEquals(0, web.interruptions(FinishNavigationRequest("REACHED")).size)
        assertEquals(
            NavigationInterruption.MAX,
            web.interruptions(FinishNavigationRequest("LIMIT", List(NavigationInterruption.MAX) { one })).size,
        )
        assertThrows(IllegalArgumentException::class.java) {
            web.interruptions(FinishNavigationRequest("LIMIT", List(NavigationInterruption.MAX + 1) { one }))
        }
    }

    @Test fun `a field question asks for its field in the server's words and is its own decision`() {
        var choice = "c1"
        val model =
            JevNavigationModel(
                OpenRouterSystemOne { _, _, body ->
                    val request = mapper.valueToTree<com.fasterxml.jackson.databind.JsonNode>(body)
                    val decision = request.path("questions").path("decision")
                    assertTrue(decision.path("instructions").asText().contains(RecipeField.ROOM_TYPE.meaning))
                    assertEquals(
                        listOf("c0", "c1", "NONE", "UNCERTAIN"),
                        decision
                            .path("criteria")
                            .fieldNames()
                            .asSequence()
                            .toList(),
                    )
                    mapper.readTree("""{"answers":{"decision":{"type":"choice","choice":"$choice","probabilities":{"$choice":0.9}}}}""")
                },
                "fixture-model",
            )
        val columns = listOf(NavigationChoice("c0", "Tên phòng: 101, 102"), NavigationChoice("c1", "Hạng phòng: Standard, Deluxe"))
        val asking =
            question(NavigationDecisionKind.GOAL)
                .copy(kind = NavigationDecisionKind.FIELD, action = null, choices = columns, field = RecipeField.ROOM_TYPE)
        assertEquals("c1", model.decide("Goal", emptyList(), asking, null).answer)
        choice = "NONE"
        assertEquals("NONE", model.decide("Goal", emptyList(), asking, null).answer)
        // The same page and columns asked for another field is another question.
        assertNotEquals(asking.identity, asking.copy(field = RecipeField.ROOM_NAME).identity)
        // Only a FIELD question names a field, it always names one, and it offers columns besides NONE and UNCERTAIN.
        assertThrows(IllegalArgumentException::class.java) { question(NavigationDecisionKind.FIELD) }
        assertThrows(IllegalArgumentException::class.java) { question(NavigationDecisionKind.GOAL).copy(field = RecipeField.ROOM_NAME) }
        assertThrows(IllegalArgumentException::class.java) { asking.copy(choices = emptyList()) }
        assertThrows(IllegalArgumentException::class.java) { asking.copy(choices = columns + NavigationChoice("NONE", "none")) }
    }

    @Test fun `exploration sends each option once and gates on the share not given to NONE`() {
        var choice = "0:e1"
        var probabilities = """{"0:e1":0.3,"0:e2":0.6,"NONE":0.1}"""
        val model =
            JevNavigationModel(
                OpenRouterSystemOne { _, _, body ->
                    val request = mapper.valueToTree<com.fasterxml.jackson.databind.JsonNode>(body)
                    // One question; the options are its criteria and appear nowhere else.
                    assertEquals(
                        listOf("decision"),
                        request
                            .path("questions")
                            .fieldNames()
                            .asSequence()
                            .toList(),
                    )
                    assertEquals(false, request.path("state").has("offeredActions"))
                    val criteria = request.path("questions").path("decision").path("criteria")
                    assertEquals(listOf("0:e1", "0:e2", "NONE"), criteria.fieldNames().asSequence().toList())
                    assertEquals(1, mapper.writeValueAsString(request).split("Guests").size - 1)
                    mapper.readTree(
                        """{"answers":{"decision":{"type":"choice","choice":"$choice","probabilities":$probabilities}}}""",
                    )
                },
                "fixture-model",
            )
        val question =
            question(
                NavigationDecisionKind.EXPLORE,
            ).copy(choices = listOf(NavigationChoice("0:e1", "Rooms"), NavigationChoice("0:e2", "Guests")))
        // Two useful leads split the ranking; the lead share 0.9 still lets the chosen one go on.
        assertEquals("0:e1", model.decide("Goal", emptyList(), question, null).answer)
        probabilities = """{"0:e1":0.3,"0:e2":0.2,"NONE":0.5}"""
        assertEquals("UNCERTAIN", model.decide("Goal", emptyList(), question, null).answer)
        probabilities = """{"0:e1":0.2,"0:e2":0.1,"NONE":0.7}"""
        assertEquals("NONE", model.decide("Goal", emptyList(), question, null).answer)
        choice = "NONE"
        assertEquals("NONE", model.decide("Goal", emptyList(), question, null).answer)
        // Below the floor the chosen action is a guess, whatever the lead share.
        choice = "0:e1"
        probabilities = """{"0:e1":0.1,"0:e2":0.85,"NONE":0.05}"""
        assertEquals("UNCERTAIN", model.decide("Goal", emptyList(), question, null).answer)
        // A provider that reports only the chosen probability is gated by that probability alone.
        probabilities = """{"0:e1":0.7}"""
        assertEquals("0:e1", model.decide("Goal", emptyList(), question, null).answer)
        probabilities = """{"0:e1":0.3,"0:e2":1.2}"""
        assertThrows(IllegalArgumentException::class.java) { model.decide("Goal", emptyList(), question, null) }
        probabilities = """{"0:e1":1.2}"""
        assertThrows(IllegalArgumentException::class.java) { model.decide("Goal", emptyList(), question, null) }
        choice = "0:e99"
        probabilities = """{"0:e99":0.9}"""
        assertThrows(IllegalStateException::class.java) { model.decide("Goal", emptyList(), question, null) }
        assertThrows(IllegalArgumentException::class.java) { model.decide("Goal", emptyList(), question.copy(choices = emptyList()), null) }
    }

    @Test fun `prompt size counts each part once by the rule the Extension shares`() {
        val element =
            NavigationCandidate(
                0,
                "e1",
                "button",
                "Xem",
                listOf(CandidateAncestor("row", "Phòng 101")),
                text = "Chi tiết",
                url = "/rooms",
            )
        val source = evidence.copy(candidates = listOf(element))
        val question =
            NavigationQuestion(
                "r1",
                NavigationDecisionKind.GUARD,
                source,
                null,
                NavigationAction("CLICK", 0, "e1"),
                listOf(NavigationChoice("CLICK:0:e1", "{\"role\":\"button\"}")),
                "{\"screen\":\"x\"}",
            )
        // Same vector as navigation.test.ts 'counts a prompt by the rule the server shares'.
        assertEquals(3124, question.promptChars("Mở danh sách phòng", emptyList()))
        // A Guard does not read the goal's expected facts, so they are not counted for it.
        assertEquals(3124, question.promptChars("Mở danh sách phòng", listOf("Mã phòng", "Trạng thái")))
        // A decision aimed at the goal counts each expected fact once, beside the goal.
        val explore = question.copy(kind = NavigationDecisionKind.EXPLORE)
        assertEquals(3124 + 8 + 10, explore.promptChars("Mở danh sách phòng", listOf("Mã phòng", "Trạng thái")))
    }

    @Test fun `only decisions aimed at the goal read its expected facts`() {
        val facts = listOf("Mã phòng")
        assertEquals(
            setOf(NavigationDecisionKind.EXPLORE, NavigationDecisionKind.FRONTIER, NavigationDecisionKind.GOAL),
            NavigationDecisionKind.entries.filter { it.weighsGoal }.toSet(),
        )
        assertEquals(emptyList<String>(), question(NavigationDecisionKind.GUARD).goalFacts(facts))
        assertEquals(emptyList<String>(), question(NavigationDecisionKind.JUDGE).goalFacts(facts))
        assertEquals(facts, question(NavigationDecisionKind.GOAL).goalFacts(facts))
    }

    @Test fun `a hover is approved at a lower certainty than a click because it cannot write`() {
        var probability = 0.80
        val model =
            JevNavigationModel(
                OpenRouterSystemOne { _, _, _ ->
                    mapper.readTree("""{"answers":{"decision":{"type":"choice","choice":"YES","probabilities":{"YES":$probability}}}}""")
                },
                "fixture-model",
            )
        val click = question(NavigationDecisionKind.GUARD)
        val hover = click.copy(action = NavigationAction("HOVER", 0, "e1"))
        assertEquals("UNCERTAIN", model.decide("Goal", emptyList(), click, GuardBar.CLICK).answer)
        assertEquals("YES", model.decide("Goal", emptyList(), hover, GuardBar.HOVER).answer)
        probability = 0.74
        assertEquals("UNCERTAIN", model.decide("Goal", emptyList(), hover, GuardBar.HOVER).answer)
        probability = 0.75
        assertEquals("YES", model.decide("Goal", emptyList(), hover, GuardBar.HOVER).answer)
        assertThrows(IllegalArgumentException::class.java) {
            JevNavigationModel(
                OpenRouterSystemOne {
                    _,
                    _,
                    _,
                    ->
                    mapper.nullNode()
                },
                "fixture-model",
                guardThreshold = 0.80,
                hoverGuardThreshold = 0.85,
            )
        }
    }

    @Test fun `a record's row of the run's list is approved at a lower certainty than any other click`() {
        var probability = 0.80
        val model =
            JevNavigationModel(
                OpenRouterSystemOne { _, _, _ ->
                    mapper.readTree("""{"answers":{"decision":{"type":"choice","choice":"YES","probabilities":{"YES":$probability}}}}""")
                },
                "fixture-model",
            )
        val click = question(NavigationDecisionKind.GUARD)
        assertEquals("YES", model.decide("Goal", emptyList(), click, GuardBar.RECORD_ROW).answer)
        assertEquals("UNCERTAIN", model.decide("Goal", emptyList(), click, GuardBar.CLICK).answer)
        probability = 0.74
        assertEquals("UNCERTAIN", model.decide("Goal", emptyList(), click, GuardBar.RECORD_ROW).answer)
        probability = 0.75
        assertEquals("YES", model.decide("Goal", emptyList(), click, GuardBar.RECORD_ROW).answer)
        // A Guard needs its bar, and only a Guard has one.
        assertThrows(IllegalArgumentException::class.java) { model.decide("Goal", emptyList(), click, null) }
        assertThrows(IllegalArgumentException::class.java) {
            model.decide("Goal", emptyList(), question(NavigationDecisionKind.JUDGE), GuardBar.CLICK)
        }
        // The record-row bar never lies above the click bar.
        assertThrows(IllegalArgumentException::class.java) {
            JevNavigationModel(
                OpenRouterSystemOne { _, _, _ -> mapper.nullNode() },
                "fixture-model",
                guardThreshold = 0.80,
                recordRowGuardThreshold = 0.85,
            )
        }
    }

    @Test fun `the goal check weighs the goal's expected facts and an unsure answer is not success`() {
        var probability = 0.84
        val states = mutableListOf<com.fasterxml.jackson.databind.JsonNode>()
        val model =
            JevNavigationModel(
                OpenRouterSystemOne { _, _, body ->
                    val request = mapper.valueToTree<com.fasterxml.jackson.databind.JsonNode>(body)
                    val decision = request.path("questions").path("decision")
                    assertEquals("noul", decision.path("type").asText())
                    assertTrue(decision.path("instructions").asText().contains("expect is given"))
                    assertTrue(decision.path("instructions").asText().contains("A form for creating or editing one record is not"))
                    states.add(request.path("state"))
                    mapper.readTree("""{"answers":{"decision":{"type":"noul","noul":$probability}}}""")
                },
                "fixture-model",
            )
        val goal = question(NavigationDecisionKind.GUARD).copy(kind = NavigationDecisionKind.GOAL, action = null)
        val expect = listOf("Mã phòng", "Trạng thái")
        assertEquals("UNCERTAIN", model.decide("Mở danh sách phòng", expect, goal, null).answer)
        probability = 0.85
        assertEquals("YES", model.decide("Mở danh sách phòng", expect, goal, null).answer)
        probability = 0.15
        assertEquals("NO", model.decide("Mở danh sách phòng", emptyList(), goal, null).answer)
        assertEquals(expect, states[0].path("expect").map { it.asText() })
        // A free-text goal sends no expected facts at all.
        assertTrue(states[2].path("expect").isNull || states[2].path("expect").isMissingNode)
    }

    @Test fun `judgment includes observed hover progress and still requires the judgment threshold`() {
        var probability = 0.84
        val model =
            JevNavigationModel(
                OpenRouterSystemOne { _, _, body ->
                    val request = mapper.valueToTree<com.fasterxml.jackson.databind.JsonNode>(body)
                    val decision = request.path("questions").path("decision")
                    assertEquals("choice", decision.path("type").asText())
                    assertTrue(decision.path("instructions").asText().contains("a ref change alone"))
                    assertTrue(
                        decision
                            .path(
                                "instructions",
                            ).asText()
                            .contains("a form for creating or editing a record is the wrong destination and FAIL"),
                    )
                    assertTrue(
                        decision
                            .path("criteria")
                            .path("VALID")
                            .asText()
                            .contains("after hover"),
                    )
                    mapper.readTree(
                        """{"answers":{"decision":{"type":"choice","choice":"VALID","probabilities":{"VALID":$probability}}}}""",
                    )
                },
                "fixture-model",
            )
        assertEquals("UNCERTAIN", model.decide("Goal", emptyList(), question(NavigationDecisionKind.JUDGE), null).answer)
        probability = 0.85
        assertEquals("VALID", model.decide("Goal", emptyList(), question(NavigationDecisionKind.JUDGE), null).answer)
    }

    @Test fun `web evidence recomputes the Extension screen and rejects forged state refs names and versions`() {
        val web = NavigationWebMapper(mapper)
        val command = web.evidence(vector)
        assertEquals(vector.state, command.state)
        assertEquals(NavigationScreenCommand(vectorScreen.id, vectorScreen.route, vectorScreen.skeleton), command.screen)
        assertEquals(mapOf("id" to "tab-used"), command.candidates[0].attributes)
        assertEquals(listOf("#empty"), command.candidates[1].selector)
        assertThrows(IllegalArgumentException::class.java) { web.evidence(vector.copy(state = "0".repeat(64))) }
        assertThrows(IllegalArgumentException::class.java) { web.evidence(vector.copy(candidates = listOf(used.copy(ref = "e9")))) }
        assertThrows(IllegalArgumentException::class.java) { web.evidence(vector.copy(candidates = listOf(used.copy(name = "Xóa")))) }
        assertThrows(IllegalArgumentException::class.java) { web.evidence(vector.copy(candidates = listOf(used.copy(text = "Forged")))) }
        assertThrows(IllegalArgumentException::class.java) { web.evidence(vector.copy(candidates = listOf(used.copy(url = "/forged")))) }
        assertThrows(IllegalArgumentException::class.java) { web.evidence(vector.copy(screen = vectorScreen.copy(id = "0".repeat(64)))) }
        assertThrows(IllegalArgumentException::class.java) {
            web.evidence(vector.copy(screen = vectorScreen.copy(skeleton = vectorScreen.skeleton.drop(1))))
        }
        assertThrows(IllegalArgumentException::class.java) { web.evidence(vector.copy(snapshot = null)) }
        assertThrows(IllegalArgumentException::class.java) {
            web.evidence(vector.copy(snapshot = snapshot.replace("Trống", "Xóa")))
        }
        val v2 = snapshot.replace("aria-semantic-v3", "aria-semantic-v2")
        assertThrows(IllegalArgumentException::class.java) {
            web.evidence(
                vector.copy(snapshot = v2, canonical = semantic.replace("v3", "v2"), state = navigationHash(semantic.replace("v3", "v2"))),
            )
        }
    }

    @Test fun `screen identity ignores timers counters records support frames and query data`() {
        val tree =
            listOf(
                ScreenElement("heading", "Phòng (12)", level = 1),
                ScreenElement("tab", "Đang sử dụng (3)", selected = true),
                ScreenElement("timer", "12:00"),
                ScreenElement("row", children = listOf(ScreenElement("heading", "Nguyễn Văn A", level = 2))),
            ) + listOf("P101", "P102", "P103").map { ScreenElement("heading", "Phòng $it", level = 4) }
        val first = NavigationScreen.of(listOf(ScreenFrame(0, "https://pms.example/shop-1/p/rooms?x=1", tree)))
        val later =
            NavigationScreen.of(
                listOf(
                    ScreenFrame(0, "https://pms.example/shop-1/p/rooms?x=2", tree.map { it.copy(name = it.name.replace("12", "47")) }),
                    ScreenFrame(5, "https://chat.example", listOf(ScreenElement("iframe", "https://chat.example", unavailable = true))),
                ),
            )
        assertEquals(first, later)
        assertEquals(listOf("heading1:phòng", "headings4:phòng", "selected-tab:đang sử dụng", "tab:đang sử dụng"), first.skeleton)
        assertEquals("/:id/p/rooms", first.route)
        assertEquals("phòng đang ở", NavigationScreen.text("Phòng 101 – Đang ở\u00a0(3)"))
        // A record opened in its table stays on the list's screen: what its cell holds (tabs, tables) is the record's.
        val list = ScreenElement("grid", children = listOf(ScreenElement("row", children = listOf(ScreenElement("columnheader", "Tên")))))
        val detail =
            ScreenElement(
                "row",
                children =
                    listOf(
                        ScreenElement(
                            "gridcell",
                            children =
                                listOf(
                                    ScreenElement("tab", "Tổng quan", selected = true),
                                    ScreenElement("region", "Giá"),
                                    ScreenElement("columnheader", "Giá cơ sở"),
                                ),
                        ),
                    ),
            )
        val url = "https://pms.example/shop-1/p/types"
        val closed = NavigationScreen.of(listOf(ScreenFrame(0, url, listOf(list))))
        assertEquals(closed, NavigationScreen.of(listOf(ScreenFrame(0, url, listOf(list.copy(children = list.children + detail))))))
        assertEquals(listOf("columnheader:tên"), closed.skeleton)
    }

    @Test fun `records keep their structure only, as the Extension's record vector`() {
        val list = listOf(CandidateAncestor("list", ""), CandidateAncestor("listitem", ""))
        val grid = listOf(CandidateAncestor("grid", "Đặt phòng"), CandidateAncestor("rowgroup", ""))
        val screen =
            listOf(
                NavigationCandidate(0, "e1", "generic", "", list, "Sạch Phòng 101 Nguyễn An", attributes = mapOf("id" to "room-101")),
                NavigationCandidate(0, "e2", "generic", "", list, "Bẩn Phòng 102", attributes = mapOf("id" to "room-102")),
                NavigationCandidate(0, "e3", "row", "DP01 Nguyễn An", grid),
                NavigationCandidate(
                    0,
                    "e4",
                    "button",
                    "Xem",
                    grid + CandidateAncestor("row", "DP02 Trần Bình") + CandidateAncestor("cell", ""),
                ),
                NavigationCandidate(
                    0,
                    "e5",
                    "button",
                    "Tên khách",
                    grid + CandidateAncestor("row", "") + CandidateAncestor("columnheader", "Tên khách"),
                ),
                NavigationCandidate(0, "e6", "button", "Lưu", attributes = mapOf("id" to "save")),
            )
        val target = { index: Int -> NavigationTarget.of(screen[index], screen) }
        assertEquals("target-v2", NavigationTarget.VERSION)
        assertEquals(NavigationTarget("generic", listOf(listOf("record", "generic", "list>listitem", "id=room-#"))), target(0))
        assertEquals(target(0), target(1))
        assertEquals(listOf(listOf("record", "row", "grid>rowgroup")), target(2).strategies)
        assertEquals(listOf(listOf("record", "button", "grid>rowgroup>row>cell")), target(3).strategies)
        assertEquals(listOf("name", "button", "Tên khách"), target(4).strategies.first())
        assertTrue(listOf("attr", "button", "id", "save") in target(5).strategies)
    }

    @Test fun `target descriptor is rebuilt from the observed screen and forged targets are rejected`() {
        val web = NavigationWebMapper(mapper)
        val evidence =
            web.evidence(vector).let { observed ->
                NavigationEvidence(
                    observed.state,
                    observed.canonical,
                    observed.candidates.map {
                        val ancestors = it.ancestors.map { ancestor -> CandidateAncestor(ancestor.role, ancestor.name) }
                        NavigationCandidate(
                            it.frameId,
                            it.ref,
                            it.role,
                            it.name,
                            ancestors,
                            it.text,
                            it.url,
                            it.selector,
                            it.attributes,
                            it.place,
                        )
                    },
                    NavigationScreen(observed.screen.id, observed.screen.route, observed.screen.skeleton),
                )
            }

        // The mapper checks the descriptor's shape; the question says whether it is this page's descriptor of the control.
        fun targets(
            locator: String,
            ref: String = "e1",
        ): Boolean {
            val claimed = web.question(guard(locator, ref)).actionTarget!!
            val question =
                NavigationQuestion(
                    "guard",
                    NavigationDecisionKind.GUARD,
                    evidence,
                    null,
                    NavigationAction("CLICK", 0, ref, locator),
                    emptyList(),
                    "Observed",
                )
            return question.targets(NavigationTarget(claimed.role, claimed.strategies))
        }
        val used =
            """{"role":"tab","strategies":[["name","tab","Đang sử dụng (#)"],["attr","tab","id","tab-used"],""" +
                """["scoped","tab","Đang sử dụng (#)",""]],"version":"target-v2"}"""
        val empty =
            """{"role":"tab","strategies":[["name","tab","Trống"],["scoped","tab","Trống",""],["css","tab","#empty"]],""" +
                """"version":"target-v2"}"""
        assertEquals(used, web.question(guard(used)).action?.locator)
        assertTrue(targets(used))
        assertTrue(targets(empty, "e2"))
        assertFalse(targets(empty))
        assertFalse(targets(used.replace("tab-used", "tab-delete")))
        val legacy = """{"version":"css-v1","selector":["#empty"],"role":"tab","name":"Trống","text":"","url":"","ancestors":[]}"""
        assertThrows(IllegalArgumentException::class.java) { web.question(guard(legacy, "e2")) }
        assertThrows(IllegalArgumentException::class.java) {
            web.evidence(vector.copy(candidates = listOf(this.empty.copy(selector = listOf("button:nth-child(2)")))))
        }
        assertThrows(IllegalArgumentException::class.java) {
            web.evidence(vector.copy(candidates = listOf(this.used.copy(attributes = mapOf("class" to "x")))))
        }
    }

    @Test fun `an icon button is placed among its unnamed siblings, disabled ones counted, as the Extension places it`() {
        // A pager: first and previous disabled, a page number, next and last; the icon buttons have no name or text.
        val snapshot =
            """{"frames":[{"frameId":0,"tree":[{"children":[{"disabled":true,"ref":"e1","role":"button"},""" +
                """{"disabled":true,"ref":"e2","role":"button"},{"name":"1","ref":"e3","role":"button"},""" +
                """{"ref":"e4","role":"button"},{"ref":"e5","role":"button"}],"role":"generic"},""" +
                """{"children":[{"ref":"e6","role":"button"}],"role":"banner"}],""" +
                """"url":"https://pms.example/shop-12/p/rooms"}],"version":"aria-semantic-v3"}"""
        val canonical = snapshot.replace(Regex("\"ref\":\"\\w+\","), "").replace("\"frameId\":0,", "")
        val screen =
            NavigationScreen.of(
                listOf(
                    ScreenFrame(
                        0,
                        "https://pms.example/shop-12/p/rooms",
                        listOf(
                            ScreenElement(
                                "generic",
                                children = listOf("", "", "1", "", "").map { ScreenElement("button", it) },
                            ),
                            ScreenElement("banner", children = listOf(ScreenElement("button"))),
                        ),
                    ),
                ),
            )
        val pager = listOf(NavigationAncestorRequest("generic", ""))
        val candidates =
            listOf(
                NavigationCandidateRequest(0, "e3", "button", "1", pager),
                NavigationCandidateRequest(0, "e4", "button", "", pager, place = "3/4"),
                NavigationCandidateRequest(0, "e5", "button", "", pager, place = "4/4"),
                NavigationCandidateRequest(0, "e6", "button", "", listOf(NavigationAncestorRequest("banner", "")), place = "1/1"),
            )
        val request =
            NavigationEvidenceRequest(
                navigationHash(canonical),
                canonical,
                candidates,
                NavigationScreenRequest(screen.id, screen.route, screen.skeleton),
                snapshot,
            )
        val web = NavigationWebMapper(mapper)
        val observed = web.evidence(request).candidates
        assertEquals(listOf("", "3/4", "4/4", "1/1"), observed.map { it.place })
        // A place the snapshot does not give the control is forged.
        assertThrows(IllegalArgumentException::class.java) {
            web.evidence(request.copy(candidates = listOf(candidates[1].copy(place = "1/2"))))
        }
        assertThrows(IllegalArgumentException::class.java) {
            web.evidence(request.copy(candidates = listOf(candidates[0].copy(place = "1/1"))))
        }
        val screenCandidates =
            observed.map {
                val ancestors = it.ancestors.map { ancestor -> CandidateAncestor(ancestor.role, ancestor.name) }
                NavigationCandidate(it.frameId, it.ref, it.role, it.name, ancestors, it.text, it.url, place = it.place)
            }
        // The same descriptor as sync-pms/navigation/locator.ts learns for the next page.
        assertEquals(
            NavigationTarget("button", listOf(listOf("place", "button", "3/4", "generic:"))),
            NavigationTarget.of(screenCandidates[1], screenCandidates),
        )
    }

    @Test fun `an icon button named by an icon-font glyph only is placed as one without a name`() {
        // KiotViet's pager (live, 2026-11-04): first, previous, the page number, next and last, the icons named by glyphs.
        val web = NavigationWebMapper(mapper)
        val places = { next: String, place: String ->
            val icons = listOf("\ue919", "\ue902", "1", next, "\ue98a")
            val buttons =
                icons.mapIndexed { at, name ->
                    (if (at < 2) """{"disabled":true,""" else "{") + """"name":"$name","ref":"e${at + 1}","role":"button"}"""
                }
            val snapshot =
                """{"frames":[{"frameId":0,"tree":[{"children":[${buttons.joinToString(",")}],"role":"generic"}],""" +
                    """"url":"https://pms.example/shop-12/p/rooms"}],"version":"aria-semantic-v3"}"""
            val canonical = snapshot.replace(Regex("\"ref\":\"\\w+\","), "").replace("\"frameId\":0,", "")
            val screen =
                NavigationScreen.of(
                    listOf(
                        ScreenFrame(
                            0,
                            "https://pms.example/shop-12/p/rooms",
                            listOf(ScreenElement("generic", children = icons.map { ScreenElement("button", it) })),
                        ),
                    ),
                )
            val pager = listOf(NavigationAncestorRequest("generic", ""))
            val candidates =
                listOf(
                    NavigationCandidateRequest(0, "e3", "button", "1", pager),
                    NavigationCandidateRequest(0, "e4", "button", next, pager, place = place),
                )
            web
                .evidence(
                    NavigationEvidenceRequest(
                        navigationHash(canonical),
                        canonical,
                        candidates,
                        NavigationScreenRequest(screen.id, screen.route, screen.skeleton),
                        snapshot,
                    ),
                ).candidates
                .map { it.place }
        }
        assertEquals(listOf("", "3/4"), places("\ue903", "3/4"))
        // A glyph beside words is a name: the control has no place, and one given to it is forged.
        assertEquals(listOf("", ""), places("\ue903 Sau", ""))
        assertThrows(IllegalArgumentException::class.java) { places("\ue903 Sau", "3/4") }
    }

    @Test fun `source action must be observed and ref identity is never normalized`() {
        assertNotEquals(evidence.state, navigationHash(canonical.replace("e1", "e2")))
        val scope = NavigationScope(NavigationActor("OWNER", "id", "hotel"), "https://pms.example.test")
        assertEquals(scope.key, scope.copy(actor = NavigationActor("STAFF", "another", "hotel")).key)
        assertNotEquals(scope.key, scope.copy(actor = NavigationActor("OWNER", "id", "another")).key)
        assertNotEquals(scope.key, scope.copy(origin = "https://other.example.test").key)
        assertThrows(IllegalArgumentException::class.java) {
            question(NavigationDecisionKind.GUARD).copy(action = NavigationAction(frameId = 0, ref = "e2"))
        }
        assertThrows(IllegalArgumentException::class.java) {
            NavigationScope(NavigationActor("OWNER", "id", "hotel"), "https://pms.example.test/path")
        }
    }

    @Test fun `data-changing controls are refused for clicks whatever their accents icons or case`() {
        val click = NavigationAction(frameId = 0, ref = "e1")

        fun refused(
            name: String,
            text: String = "",
            ancestors: List<CandidateAncestor> = emptyList(),
            action: NavigationAction = click,
        ) = NavigationSafety.refuses(action, NavigationCandidate(0, "e1", "button", name, ancestors, text))
        listOf(
            "Lưu",
            "Trả phòng và thanh toán",
            "Thanh toán (F9)",
            "Trả phòng",
            "XOÁ",
            "Xóa phòng",
            "\uf055 Phòng mới",
            "Tạo mới",
            "In \uf0d8",
            "\ue97b Xuất file",
            "\uf2f1 Đồng bộ",
            "Đăng ký ngay",
            "Đăng xuất",
            "Hủy đặt phòng",
            "Check-out",
            "Save changes",
            "Log out",
        ).forEach { assertTrue(refused(it), it) }
        assertTrue(refused("", text = "Nhận phòng"))
        assertTrue(refused("\uf055 Phụ thu"))
        val alert = listOf(CandidateAncestor("alertdialog", "Bạn có chắc?"))
        assertTrue(refused("Đồng ý", ancestors = alert))
        assertTrue(refused("OK", ancestors = alert))
        // The enclosing dialog leads the nearest four ancestors however deep the control sits.
        val deep = listOf(CandidateAncestor("dialog", "Xác nhận")) + List(4) { CandidateAncestor("generic", "") }
        assertTrue(refused("OK", ancestors = deep))
        assertTrue(refused("Có", ancestors = deep))
        // The booking form's submit, in a dialog or a form; the menu entry and the opener stay allowed.
        assertTrue(refused("Đặt phòng", ancestors = deep))
        assertTrue(refused("\ue9c1 Đặt phòng", ancestors = listOf(CandidateAncestor("form", ""))))
        assertFalse(refused("\ue9c1 Đặt phòng"))
        assertFalse(refused("+ Đặt phòng"))
        assertFalse(refused("Sửa đặt phòng", ancestors = deep))
        assertFalse(refused("Đóng", ancestors = deep))
        listOf(
            "Hủy",
            "Cancel",
            "Đóng",
            "Close",
            "Sửa đặt phòng",
            "Chỉnh sửa",
            "\ue9c1 Đặt phòng",
            "Lễ tân",
            "Thông tin gian hàng",
            "\uf333 Chờ xác nhận",
            "\ue122 Sắp trả (1)",
            "Xem thêm",
            "Inbox",
            "Payments",
            "OK",
        ).forEach { assertFalse(refused(it), it) }
        assertFalse(refused("Lưu", action = click.copy(kind = "HOVER")))
    }

    @Test fun `the room type edit dialog is read and closed but never saved`() {
        // Catalog import opens "Sửa hạng phòng" only to read the capacity, as "Sửa đặt phòng" for stays.
        val dialog = listOf(CandidateAncestor("dialog", "Sửa hạng phòng")) + List(3) { CandidateAncestor("generic", "") }

        fun refused(name: String) =
            NavigationSafety.refuses(
                NavigationAction(frameId = 0, ref = "e1"),
                NavigationCandidate(0, "e1", "button", name, dialog),
            )
        listOf("Lưu", " Lưu", "LƯU", "Lưu & Thêm mới", "Save").forEach { assertTrue(refused(it), it) }
        listOf("Bỏ qua", "Hủy", "Đóng", "Cancel").forEach { assertFalse(refused(it), it) }
        assertFalse(
            NavigationSafety.refuses(
                NavigationAction(frameId = 0, ref = "e1"),
                NavigationCandidate(0, "e1", "link", "Sửa hạng phòng", emptyList()),
            ),
        )
    }

    @Test fun `only one record's row of a table, holding nothing but its cells, is a record row`() {
        val click = NavigationAction(frameId = 0, ref = "e1")
        val table = setOf("generic", "grid", "rowgroup")

        fun row(
            enclosing: Set<String> = table,
            holds: Set<String> = setOf("gridcell"),
            role: String = "row",
            name: String = "STD Standard 4",
        ) = NavigationCandidate(0, "e1", role, name, enclosing = enclosing, holds = holds)
        assertTrue(NavigationSafety.recordRow(click, row()))
        assertTrue(NavigationSafety.recordRow(click, row(enclosing = setOf("table"), holds = setOf("cell", "rowheader"))))
        // A row holding a control (a delete or pay button, an inline input), a header row, a group of rows.
        listOf("button", "link", "textbox", "checkbox", "combobox", "menuitem", "columnheader", "row", "grid", "form").forEach {
            assertFalse(NavigationSafety.recordRow(click, row(holds = setOf("gridcell", it))), it)
        }
        // A row in a dialog or a form, however deep, or outside any table.
        listOf("dialog", "alertdialog", "form").forEach { assertFalse(NavigationSafety.recordRow(click, row(enclosing = table + it)), it) }
        assertFalse(NavigationSafety.recordRow(click, row(enclosing = setOf("generic", "list"))))
        // Not a row, not a click, or a row whose words begin with a business verb.
        assertFalse(NavigationSafety.recordRow(click, row(role = "button")))
        assertFalse(NavigationSafety.recordRow(click.copy(kind = "HOVER"), row()))
        assertFalse(NavigationSafety.recordRow(click, row(name = "Xóa phòng")))
        // The lower bar needs the run's own list as well; the list is only asked about for a record's row.
        var asked = 0
        val listRead = {
            asked++
            true
        }
        assertEquals(GuardBar.RECORD_ROW, NavigationSafety.bar(click, row(), listRead))
        assertEquals(GuardBar.CLICK, NavigationSafety.bar(click, row()) { false })
        assertEquals(GuardBar.CLICK, NavigationSafety.bar(click, row(holds = setOf("button")), listRead))
        assertEquals(GuardBar.HOVER, NavigationSafety.bar(click.copy(kind = "HOVER"), row(), listRead))
        assertEquals(1, asked)
    }

    // Same page as the Extension's privacy vector (sync-pms/navigation/navigation.test.ts, "Model privacy"):
    // person and shop data go, room numbers, statuses, amounts and UI words stay, also when a name is
    // spelled like UI text.
    private val privatePage =
        """{"frames":[{"tree":[{"level":1,"name":"Sơ đồ phòng","role":"heading"},""" +
            """{"name":"Lễ tân","role":"link","url":"/hoa-mai/bookings"},""" +
            """{"name":"Khách hàng","role":"link","url":"/hoa-mai/customers"},""" +
            """{"name":"Nhân viên","role":"link","url":"/hoa-mai/staff"},""" +
            """{"name":"","placeholder":"Tìm khách hàng","role":"textbox","text":"Lê Thị Hoa"},""" +
            """{"children":[{"name":"Sạch","role":"option"}],"role":"listbox"},""" +
            """{"role":"generic","text":"Khách sạn Hoa Mai"},""" +
            """{"children":[{"children":[{"name":"Phòng","role":"columnheader"},""" +
            """{"name":"Khách hàng ${"\ue9d4"}","role":"columnheader"},""" +
            """{"name":"Người đặt","role":"columnheader"},""" +
            """{"name":"Trạng thái","role":"columnheader"}],"role":"row"},""" +
            """{"children":[{"name":"STD203","role":"gridcell"},{"name":"Nguyễn Văn An","role":"gridcell"},""" +
            """{"children":[{"name":"Trần Thị Bình","role":"link"}],"role":"gridcell"},""" +
            """{"name":"Đang ở","role":"gridcell"}],"name":"STD203 Nguyễn Văn An Trần Thị Bình Đang ở","role":"row"},""" +
            """{"children":[{"name":"STD204","role":"gridcell"},""" +
            """{"children":[{"name":"Sạch","role":"link"}],"role":"gridcell"},""" +
            """{"name":"Lễ Tân","role":"gridcell"},""" +
            """{"name":"Trống","role":"gridcell"}],"name":"STD204 Sạch Lễ Tân Trống","role":"row"}],"role":"grid"},""" +
            """{"children":[{"level":4,"name":"Phạm Minh Đức","role":"heading"},""" +
            """{"role":"generic","text":"0912 345 678"}],"role":"generic"},""" +
            """{"children":[{"role":"generic","text":"Thông tin"},""" +
            """{"role":"generic","text":"0987654321"}],"role":"generic"},""" +
            """{"children":[{"role":"generic","text":"Khách hàng:"},""" +
            """{"children":[{"cursor":"pointer","name":"Đỗ Quang Huy","role":"generic"},""" +
            """{"name":"Thêm khách","role":"button"}],"role":"generic"}],"role":"generic"},""" +
            """{"role":"generic","text":"Vũ Thị Mai - 0901234567"},"Hoàng Văn Nam vừa tạo hóa đơn với giá trị 1.500.000 đ lúc 14:30 03/11/2026","Sđt 0912 345 678, CCCD 001203004567, an.nguyen@mail.vn, hộ chiếu B1234567"],"url":"https://pms.example/hoa-mai/reception"}],"version":"aria-semantic-v3"}"""
    private val privateEvidence =
        NavigationEvidence(
            navigationHash(privatePage),
            privatePage,
            emptyList(),
            NavigationScreen(
                "b948af2abd0b84710ca2184b29af28aec71a50b931669910565c5e0d9d935cd9",
                "/hoa-mai/reception",
                listOf("heading1:sơ đồ phòng"),
            ),
        )

    @Test fun `model inputs hide people numbers and the shop slug exactly as the Extension does`() {
        val privacy = NavigationPrivacy.privacy(privateEvidence)
        assertEquals(
            listOf(
                NavigationPrivacy.Value("Hoàng Văn Nam", inside = true, exact = true),
                NavigationPrivacy.Value("Nguyễn Văn An", inside = true, exact = true),
                NavigationPrivacy.Value("Phạm Minh Đức", inside = true, exact = true),
                NavigationPrivacy.Value("Trần Thị Bình", inside = true, exact = true),
                NavigationPrivacy.Value("Đỗ Quang Huy", inside = true, exact = true),
                NavigationPrivacy.Value("Lê Thị Hoa", inside = true, exact = true),
                NavigationPrivacy.Value("Vũ Thị Mai", inside = true, exact = true),
                NavigationPrivacy.Value("hoa-mai", inside = true, exact = true),
                NavigationPrivacy.Value("Lễ Tân", inside = true, exact = true),
                // A guest named like the status option: removed in its own cell and row only.
                NavigationPrivacy.Value("Sạch", inside = false, exact = false),
            ),
            privacy.values,
        )
        val masked = NavigationPrivacy.input(privatePage, privacy)
        assertEquals(
            """{"frames":[{"tree":[{"level":1,"name":"Sơ đồ phòng","role":"heading"},""" +
                """{"name":"Lễ tân","role":"link","url":"/•/bookings"},""" +
                """{"name":"Khách hàng","role":"link","url":"/•/customers"},""" +
                """{"name":"Nhân viên","role":"link","url":"/•/staff"},""" +
                """{"name":"","placeholder":"Tìm khách hàng","role":"textbox","text":"•"},""" +
                """{"children":[{"name":"Sạch","role":"option"}],"role":"listbox"},""" +
                """{"role":"generic","text":"Khách sạn Hoa Mai"},""" +
                """{"children":[{"children":[{"name":"Phòng","role":"columnheader"},""" +
                """{"name":"Khách hàng ${"\ue9d4"}","role":"columnheader"},""" +
                """{"name":"Người đặt","role":"columnheader"},""" +
                """{"name":"Trạng thái","role":"columnheader"}],"role":"row"},""" +
                """{"children":[{"name":"STD203","role":"gridcell"},{"name":"•","role":"gridcell"},""" +
                """{"children":[{"name":"•","role":"link"}],"role":"gridcell"},""" +
                """{"name":"Đang ở","role":"gridcell"}],"name":"STD203 • • Đang ở","role":"row"},""" +
                """{"children":[{"name":"STD204","role":"gridcell"},""" +
                """{"children":[{"name":"•","role":"link"}],"role":"gridcell"},{"name":"•","role":"gridcell"},""" +
                """{"name":"Trống","role":"gridcell"}],"name":"STD204 • • Trống","role":"row"}],"role":"grid"},""" +
                """{"children":[{"level":4,"name":"•","role":"heading"},""" +
                """{"role":"generic","text":"#"}],"role":"generic"},""" +
                """{"children":[{"role":"generic","text":"Thông tin"},""" +
                """{"role":"generic","text":"#"}],"role":"generic"},""" +
                """{"children":[{"role":"generic","text":"Khách hàng:"},""" +
                """{"children":[{"cursor":"pointer","name":"•","role":"generic"},""" +
                """{"name":"Thêm khách","role":"button"}],"role":"generic"}],"role":"generic"},""" +
                """{"role":"generic","text":"• - #"},"• vừa tạo hóa đơn với giá trị 1.500.000 đ lúc 14:30 03/11/2026","Sđt #, CCCD #, #, hộ chiếu #"],"url":"https://pms.example/•/reception"}],"version":"aria-semantic-v3"}""",
            masked,
        )
        assertEquals(masked, NavigationPrivacy.input(masked, privacy))
        assertEquals("• #", NavigationPrivacy.text("Nguyễn Văn An 0912345678", privacy))
        assertEquals("• #", NavigationPrivacy.input("Nguyễn Văn An 0912345678", privacy))
        val context =
            """{"kind":"GUARD","goal":"Mở sơ đồ phòng","screen":"${"a".repeat(64)}","description":"Sơ đồ phòng của Hoa Mai",""" +
                """"action":"CLICK:0:e1","before":{"rows":[""" +
                """{"frameId":0,"path":["grid:","row:STD203 Nguyễn Văn An Trần Thị Bình Đang ở"],""" +
                """"role":"gridcell","name":"Nguyễn Văn An"},""" +
                """{"frameId":0,"path":["grid:","row:STD204 Sạch Lễ Tân Trống","gridcell:"],"role":"link","name":"Sạch","ref":"e7"},""" +
                """{"frameId":0,"path":["listbox:"],"role":"option","name":"Sạch","ref":"e5"},""" +
                """{"frameId":0,"path":[],"text":"Hoàng Văn Nam vừa tạo hóa đơn với giá trị"}]}}"""
        assertEquals(
            context
                .replace("row:STD203 Nguyễn Văn An Trần Thị Bình Đang ở", "row:STD203 • • Đang ở")
                .replace("\"name\":\"Nguyễn Văn An\"", "\"name\":\"•\"")
                .replace("row:STD204 Sạch Lễ Tân Trống", "row:STD204 Sạch • Trống")
                .replace("Hoàng Văn Nam vừa", "• vừa"),
            NavigationPrivacy.input(context, privacy),
        )
        // A guest link's own name leaves the rows it sits in.
        val guest = NavigationCandidate(0, "e6", "link", "Hoa", listOf(CandidateAncestor("row", "STD101 Hoa")))
        val renamed = privatePage.replace("Trần Thị Bình", "Hoa")
        val hoa = NavigationPrivacy.privacy(privateEvidence.copy(state = navigationHash(renamed), canonical = renamed))
        assertEquals(
            """{"role":"link","name":"•","text":"","url":"","ancestors":[{"role":"row","name":"STD101 •"}]}""",
            mapper.writeValueAsString(NavigationPrivacy.element(guest, hoa)),
        )
    }

    @Test fun `every provider input is masked before it leaves the server`() {
        val bodies = mutableListOf<String>()
        val model =
            JevNavigationModel(
                OpenRouterSystemOne { _, _, body ->
                    bodies += mapper.writeValueAsString(body)
                    mapper.readTree("""{"answers":{"decision":{"type":"choice","choice":"0:e1","probabilities":{"0:e1":0.9}}}}""")
                },
                "fixture-model",
            )
        val guest = NavigationCandidate(0, "e1", "link", "Nguyễn Văn An", listOf(CandidateAncestor("row", "Nguyễn Văn An 0912345678")))
        val question =
            NavigationQuestion(
                "request",
                NavigationDecisionKind.RECOVER,
                privateEvidence.copy(candidates = listOf(guest)),
                null,
                NavigationAction(frameId = 0, ref = "e1"),
                listOf(NavigationChoice("0:e1", """{"role":"link","name":"Nguyễn Văn An"}""")),
                """{"before":{"rows":[{"name":"Nguyễn Văn An","text":"0912 345 678"}]}}""",
            )
        model.decide("Mở sơ đồ phòng", emptyList(), question, null)
        assertFalse(Regex("Nguyễn|Văn|0912|hoa-mai").containsMatchIn(bodies.single()), bodies.single())
        val prompts = mutableListOf<String>()
        OpenRouterNavigationDescriptionModel(
            OpenRouterChat { _, prompt ->
                prompts += prompt.instructions[1].text.orEmpty()
                ChatResponse(listOf(Generation(AssistantMessage("Sơ đồ phòng"))))
            },
            "deepseek/deepseek-v4.1-flash-1017",
        ).describe(privateEvidence, null)
        assertFalse(
            Regex("Nguyễn|Văn|Bình|Phạm|Đỗ|Vũ|Lê Thị|0912|0987|001203004567|B1234567|an.nguyen|hoa-mai").containsMatchIn(prompts.single()),
            prompts.single(),
        )
        // The hotel's own name, room numbers and statuses still reach the model.
        assertTrue(Regex("Khách sạn Hoa Mai.*STD203.*Đang ở").containsMatchIn(prompts.single()), prompts.single())
    }
}
