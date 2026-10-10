package com.diid.stayflow.pmsautomation

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.pmsautomation.adapter.inbound.web.NavigationController
import com.diid.stayflow.pmsautomation.adapter.inbound.web.NavigationRecipeController
import com.diid.stayflow.pmsautomation.adapter.inbound.web.exception.NavigationExceptionHandler
import com.diid.stayflow.pmsautomation.adapter.inbound.web.mapper.NavigationWebMapper
import com.diid.stayflow.pmsautomation.adapter.outbound.persistence.JdbcNavigationRepository
import com.diid.stayflow.pmsautomation.application.port.outbound.NavigationAccess
import com.diid.stayflow.pmsautomation.application.port.outbound.NavigationDecisionModel
import com.diid.stayflow.pmsautomation.application.port.outbound.NavigationDescriptionModel
import com.diid.stayflow.pmsautomation.application.service.NavigationRecipeService
import com.diid.stayflow.pmsautomation.application.service.NavigationService
import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailure
import com.diid.stayflow.pmsautomation.domain.model.GuardBar
import com.diid.stayflow.pmsautomation.domain.model.NavigationAction
import com.diid.stayflow.pmsautomation.domain.model.NavigationActor
import com.diid.stayflow.pmsautomation.domain.model.NavigationAnswer
import com.diid.stayflow.pmsautomation.domain.model.NavigationCandidate
import com.diid.stayflow.pmsautomation.domain.model.NavigationDecisionKind
import com.diid.stayflow.pmsautomation.domain.model.NavigationEdge
import com.diid.stayflow.pmsautomation.domain.model.NavigationEvidence
import com.diid.stayflow.pmsautomation.domain.model.NavigationGrant
import com.diid.stayflow.pmsautomation.domain.model.NavigationInterruption
import com.diid.stayflow.pmsautomation.domain.model.NavigationLimits
import com.diid.stayflow.pmsautomation.domain.model.NavigationNode
import com.diid.stayflow.pmsautomation.domain.model.NavigationPurpose
import com.diid.stayflow.pmsautomation.domain.model.NavigationQuestion
import com.diid.stayflow.pmsautomation.domain.model.NavigationRecipe
import com.diid.stayflow.pmsautomation.domain.model.NavigationScope
import com.diid.stayflow.pmsautomation.domain.model.NavigationScreen
import com.diid.stayflow.pmsautomation.domain.model.RecipeBody
import com.diid.stayflow.pmsautomation.domain.model.RecipeSection
import com.diid.stayflow.pmsautomation.domain.model.RecipeSectionName
import com.diid.stayflow.pmsautomation.domain.model.RecipeStatus
import com.diid.stayflow.pmsautomation.domain.model.ScreenElement
import com.diid.stayflow.pmsautomation.domain.model.ScreenFrame
import com.diid.stayflow.pmsautomation.domain.model.navigationHash
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.http.MediaType
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Instant
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@Tag("integration")
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
class NavigationPostgresIntegrationTest {
    private val actor = NavigationActor("OWNER", "navigation-owner", "navigation-hotel")
    private val scope = NavigationScope(actor, "https://pms.example.test")
    private val action = NavigationAction(frameId = 0, ref = "e1", locator = """{"role":"button","strategies":[],"version":"target-v2"}""")

    /** One screen per name; [detail] changes only the exact page state (a timer), not the screen. */
    private fun evidence(
        name: String,
        detail: String = "",
    ): NavigationEvidence {
        val tree = """[{"role":"button","name":"$name","ref":"e1"}]"""
        val canonical = """{"version":"aria-ref-v1","frames":[{"frameId":0,"tree":$tree}],"t":"$detail"}"""
        return NavigationEvidence(
            navigationHash(canonical),
            canonical,
            listOf(NavigationCandidate(0, "e1", "button", name)),
            NavigationScreen(navigationHash("screen:$name"), "/app", listOf("heading1:$name")),
        )
    }

    /** The Extension's v3 request for a page showing heading [name] and one "Open" button. */
    private fun request(
        name: String,
        button: String = "Open",
    ): Map<String, Any> {
        val tree = """[{"level":1,"name":"$name","role":"heading"},{"name":"$button","ref":"e1","role":"button"}]"""
        val snapshot = """{"frames":[{"frameId":0,"tree":$tree,"url":"https://pms.example.test/app"}],"version":"aria-semantic-v3"}"""
        val canonical = snapshot.replace("\"ref\":\"e1\",", "").replace("\"frameId\":0,", "")
        val screen =
            NavigationScreen.of(
                listOf(
                    ScreenFrame(
                        0,
                        "https://pms.example.test/app",
                        listOf(ScreenElement("heading", name, level = 1), ScreenElement("button", button)),
                    ),
                ),
            )
        return mapOf(
            "state" to navigationHash(canonical),
            "canonical" to canonical,
            "snapshot" to snapshot,
            "screen" to mapOf("id" to screen.id, "route" to screen.route, "skeleton" to screen.skeleton),
            "candidates" to listOf(mapOf("frameId" to 0, "ref" to "e1", "role" to "button", "name" to button)),
        )
    }

    /** The Extension's v3 request for a page of [tree] (JSON, refs included), offering the controls [refs] only. */
    private fun page(
        tree: String,
        vararg refs: Pair<String, List<Pair<String, String>>>,
    ): Map<String, Any> {
        val json = jacksonObjectMapper()
        val snapshot = """{"frames":[{"frameId":0,"tree":$tree,"url":"https://pms.example.test/app"}],"version":"aria-semantic-v3"}"""

        fun strip(node: com.fasterxml.jackson.databind.JsonNode) {
            if (node is com.fasterxml.jackson.databind.node.ObjectNode) node.remove(listOf("ref", "frameId"))
            node.forEach(::strip)
        }
        val canonical = json.readTree(snapshot).also(::strip).toString()

        fun elements(nodes: com.fasterxml.jackson.databind.JsonNode): List<ScreenElement> =
            nodes.map {
                ScreenElement(
                    it.path("role").asText(),
                    it.path("name").asText(""),
                    it.get("level")?.asInt(),
                    children = elements(it.path("children")),
                )
            }
        val screen = NavigationScreen.of(listOf(ScreenFrame(0, "https://pms.example.test/app", elements(json.readTree(tree)))))
        val nodes = mutableMapOf<String, com.fasterxml.jackson.databind.JsonNode>()

        fun index(node: com.fasterxml.jackson.databind.JsonNode) {
            if (node.has("ref")) nodes[node.path("ref").asText()] = node
            node.forEach(::index)
        }
        index(json.readTree(tree))
        return mapOf(
            "state" to navigationHash(canonical),
            "canonical" to canonical,
            "snapshot" to snapshot,
            "screen" to mapOf("id" to screen.id, "route" to screen.route, "skeleton" to screen.skeleton),
            "candidates" to
                refs.map { (ref, ancestors) ->
                    mapOf(
                        "frameId" to 0,
                        "ref" to ref,
                        "role" to nodes[ref]!!.path("role").asText(),
                        "name" to nodes[ref]!!.path("name").asText(""),
                        "ancestors" to ancestors.map { (role, name) -> mapOf("role" to role, "name" to name) },
                    )
                },
        )
    }

    private fun question(
        kind: NavigationDecisionKind,
        source: NavigationEvidence,
        target: NavigationEvidence? = null,
    ) = NavigationQuestion(UUID.randomUUID().toString(), kind, source, target, action, emptyList(), "observed")

    private fun screens(vararg evidence: NavigationEvidence) = evidence.map { it.screen }

    private fun withStore(test: (JdbcNavigationRepository, JdbcTemplate) -> Unit) {
        val schema = "navigation_" + UUID.randomUUID().toString().replace("-", "")
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val source =
            DriverManagerDataSource(
                url + (if (url.contains('?')) "&" else "?") + "currentSchema=$schema",
                System.getenv("AUTH_TEST_DATABASE_USERNAME"),
                System.getenv("AUTH_TEST_DATABASE_PASSWORD"),
            )
        val db = JdbcTemplate(source)
        try {
            Flyway
                .configure()
                .dataSource(source)
                .schemas(schema)
                .defaultSchema(schema)
                .locations("classpath:db/migration")
                .load()
                .migrate()
            db.update(
                "INSERT INTO " +
                    "accommodation_owner(id,email,login_identity_id,name,created_at,updated_at) VALUES " +
                    "('navigation-owner',?,?,'Navigation " +
                    "Owner',now(),now())",
                "navigation@example.test",
                LoginIdentityFixture.forEmail(db, "navigation@example.test", "fixture"),
            )
            db.update(
                "INSERT INTO " +
                    "accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) VALUES " +
                    "('navigation-hotel','navigation-owner','Navigation " +
                    "Hotel','NAVIGATION','hotel','active','EXTERNAL',now(),now())",
            )
            test(JdbcNavigationRepository(db, TransactionTemplate(DataSourceTransactionManager(source)), jacksonObjectMapper()), db)
        } finally {
            db.execute("DROP SCHEMA IF EXISTS $schema CASCADE")
        }
    }

    @Test fun `HTTP commands validate observed refs and return client-compatible graph learning results`() =
        withStore { store, db ->
            val json = jacksonObjectMapper()
            var allowed = true
            val decided = mutableListOf<List<String>>()
            val service =
                NavigationService(
                    object : NavigationAccess {
                        override fun current(accommodationId: String): NavigationGrant {
                            if (!allowed ||
                                accommodationId != actor.accommodationId
                            ) {
                                throw NavigationFailure(
                                    "NAVIGATION_FORBIDDEN",
                                    com.diid.stayflow.pmsautomation.domain.exception.NavigationFailureKind.FORBIDDEN,
                                )
                            }
                            return NavigationGrant(actor, NavigationPurpose.entries.toSet())
                        }
                    },
                    store,
                    object : NavigationDecisionModel {
                        override fun decide(
                            goal: String,
                            expect: List<String>,
                            question: NavigationQuestion,
                            guard: GuardBar?,
                        ): NavigationAnswer {
                            decided += listOf(expect)
                            return NavigationAnswer(if (question.kind == NavigationDecisionKind.JUDGE) "VALID" else "YES", 1.0)
                        }
                    },
                    object : NavigationDescriptionModel {
                        override fun describe(
                            evidence: NavigationEvidence,
                            previous: String?,
                        ) = "Observed screen"
                    },
                    Clock.systemUTC(),
                    NavigationLimits(),
                )
            val mvc =
                MockMvcBuilders
                    .standaloneSetup(
                        NavigationController(service, NavigationWebMapper(json)),
                    ).setControllerAdvice(NavigationExceptionHandler())
                    .setMessageConverters(MappingJackson2HttpMessageConverter(json))
                    .build()
            val base = "/api/pms-automation/accommodations/navigation-hotel/runs"

            fun send(
                path: String,
                value: Any,
                status: Int = 200,
            ): com.fasterxml.jackson.databind.JsonNode {
                val response =
                    mvc
                        .perform(
                            post(path).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(value)),
                        ).andReturn()
                        .response
                assertEquals(status, response.status, response.contentAsString)
                return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
            }
            val expect = listOf("Mã phòng", "Trạng thái")
            val started = send(base, mapOf("origin" to scope.origin, "goal" to "E", "expect" to expect, "requestId" to "http-start"))
            assertEquals(80, started.path("limits").path("maxSteps").asInt())
            // A run that reads a list earns steps per record listed, within a ceiling.
            assertEquals(3, started.path("limits").path("recordSteps").asInt())
            assertEquals(400, started.path("limits").path("maxRunSteps").asInt())
            assertEquals(expect, started.path("expect").map { it.asText() })
            // A goal without expected facts stays a plain goal; too many or blank facts are refused.
            assertEquals(0, send(base, mapOf("origin" to scope.origin, "goal" to "E", "requestId" to "http-plain")).path("expect").size())
            send(base, mapOf("origin" to scope.origin, "goal" to "E", "expect" to List(13) { "fact" }, "requestId" to "http-many"), 400)
            send(base, mapOf("origin" to scope.origin, "goal" to "E", "expect" to listOf(" "), "requestId" to "http-blank"), 400)
            val path = "$base/${started.path("id").asText()}"
            val a = request("A")
            val b = request("B")
            val target = """{"role":"button","strategies":[["name","button","Open"],["scoped","button","Open",""]],"version":"target-v2"}"""
            val action = mapOf("kind" to "CLICK", "frameId" to 0, "ref" to "e1", "locator" to target)
            val described = send("$path/nodes", mapOf("evidence" to a))
            assertEquals(json.valueToTree<com.fasterxml.jackson.databind.JsonNode>(a["screen"]).path("id"), described.path("screen"))
            assertEquals("/app", described.path("route").asText())
            assertEquals("heading1:a", described.path("skeleton").path(0).asText())
            assertTrue(described.path("charged").booleanValue())
            val guard =
                send(
                    "$path/decisions",
                    mapOf(
                        "requestId" to "guard",
                        "kind" to "GUARD",
                        "source" to a,
                        "action" to action,
                        "context" to "observed A",
                    ),
                )
            val ticket = guard.path("ticket").asText()
            assertTrue(ticket.matches(Regex("[A-Za-z0-9_-]{43}")))
            // A Guard judges one action's safety, never the goal: it does not get the goal's expected facts.
            assertEquals(listOf(emptyList<String>()), decided)
            val judging =
                mapOf(
                    "requestId" to "judge",
                    "kind" to "JUDGE",
                    "source" to a,
                    "target" to b,
                    "action" to action,
                    "context" to "observed A and B",
                )
            // No ticket, a forged one, or another action: nothing is judged (and so nothing is learned).
            send("$path/decisions", judging, 409)
            send("$path/decisions", judging + ("ticket" to "forged"), 409)
            send("$path/decisions", judging + ("ticket" to ticket) + ("action" to action + ("kind" to "HOVER")), 409)
            val judge = send("$path/decisions", judging + ("ticket" to ticket))
            send("$path/decisions", mapOf("requestId" to "goal", "kind" to "GOAL", "source" to b, "context" to "observed B"))
            // The Judge judges the action's outcome without the expected facts; the goal check weighs the screen against them.
            assertEquals(listOf(emptyList(), emptyList(), expect), decided)
            // Screens seen only in decisions are not graph nodes; B is stored when the edge is learned.
            assertEquals(listOf(described.path("screen").asText()), store.graph(scope).nodes.map { it.screen.id })
            val learning =
                mapOf(
                    "requestId" to "learn",
                    "source" to (a["screen"] as Map<*, *>)["id"],
                    "target" to (b["screen"] as Map<*, *>)["id"],
                    "action" to action,
                    "guardDecisionId" to guard.path("id").asText(),
                    "judgeDecisionId" to judge.path("id").asText(),
                    "sourceScreen" to a["screen"]!!,
                    "targetScreen" to b["screen"]!!,
                )
            val forged = (b["screen"] as Map<*, *>) + ("skeleton" to listOf("heading1:x"))
            send("$path/transitions", learning + ("targetScreen" to forged), 400)
            val learned = send("$path/transitions", learning)
            assertEquals("e1", learned.path("action").path("ref").asText())
            val graph =
                json.readTree(
                    mvc
                        .perform(get("$path/graph"))
                        .andReturn()
                        .response.contentAsString,
                )
            assertEquals(
                target,
                graph
                    .path("edges")
                    .single()
                    .path("action")
                    .path("locator")
                    .asText(),
            )
            assertEquals(
                "Observed screen",
                graph
                    .path("nodes")
                    .single { it.path("screen") == described.path("screen") }
                    .path("description")
                    .asText(),
            )
            assertEquals("", store.node(scope, (b["screen"] as Map<*, *>)["id"] as String)?.description)
            // A control that changes PMS data is refused before the model, which would have said YES.
            val save = request("A", "Lưu")
            val runId = started.path("id").asText()
            val spent = db.queryForObject("SELECT model_calls FROM pmsautomation_navigation_runs WHERE id=?", Int::class.java, runId)
            val refused =
                send(
                    "$path/decisions",
                    mapOf(
                        "requestId" to "save",
                        "kind" to "GUARD",
                        "source" to save,
                        "action" to action - "locator",
                        "context" to "observed A",
                    ),
                )
            assertEquals("NO", refused.path("answer").asText())
            assertTrue(refused.path("ticket").isMissingNode || refused.path("ticket").isNull)
            // The refusal needed no model, so it spends none of the run's model calls and says so.
            assertFalse(refused.path("charged").booleanValue())
            assertEquals(
                spent,
                db.queryForObject("SELECT model_calls FROM pmsautomation_navigation_runs WHERE id=?", Int::class.java, runId),
            )
            assertTrue(guard.path("charged").booleanValue())
            // A known screen is not described again: its stored description costs no model call and says so.
            val again = send("$path/nodes", mapOf("evidence" to a))
            assertEquals("Observed screen", again.path("description").asText())
            assertFalse(again.path("charged").booleanValue())
            // Nor is a Judge after which the page is exactly the same: no progress, without the model.
            val approved =
                send(
                    "$path/decisions",
                    mapOf("requestId" to "guard-again", "kind" to "GUARD", "source" to a, "action" to action, "context" to "observed A"),
                )
            val before = db.queryForObject("SELECT model_calls FROM pmsautomation_navigation_runs WHERE id=?", Int::class.java, runId)
            val unchanged =
                send(
                    "$path/decisions",
                    judging + ("requestId" to "judge-again") + ("target" to a) + ("ticket" to approved.path("ticket").asText()),
                )
            assertEquals("NO_PROGRESS", unchanged.path("answer").asText())
            assertFalse(unchanged.path("charged").booleanValue())
            assertEquals(
                before,
                db.queryForObject("SELECT model_calls FROM pmsautomation_navigation_runs WHERE id=?", Int::class.java, runId),
            )
            send("$path/nodes", mapOf("evidence" to a + ("state" to "0".repeat(64))), 400)
            send("$path/nodes", mapOf("evidence" to a + ("screen" to (b["screen"] as Any))), 400)
            // Finishing closes the run and keeps why steps did not happen as decided; input the server refuses changes nothing.
            val stale =
                mapOf(
                    "kind" to "STALE_AFTER_GUARD",
                    "reason" to "SCREEN_CHANGED",
                    "source" to a["state"]!!,
                    "action" to "CLICK:0:e1",
                )
            val failed =
                mapOf(
                    "kind" to "EXECUTION_FAILED",
                    "reason" to "NAVIGATION_TARGET_COVERED",
                    "source" to a["state"]!!,
                    "action" to "HOVER:0:e1",
                )
            for (
            refused in
            listOf(
                List(51) { stale },
                listOf(stale + ("reason" to "TARGET_COVERED")),
                listOf(failed + ("reason" to "Click intercepted by Nguyen Van A")),
                listOf(stale + ("kind" to "OTHER")),
                listOf(stale + ("source" to "not-a-hash")),
                listOf(stale + ("action" to "e1")),
            )
            ) {
                send("$path/finish", mapOf("outcome" to "CANCELLED", "interruptions" to refused), 400)
            }

            fun recorded() =
                db.queryForObject("SELECT interruptions::text FROM pmsautomation_navigation_runs WHERE id=?", String::class.java, runId)
            assertNull(recorded())
            assertNull(db.queryForObject("SELECT outcome FROM pmsautomation_navigation_runs WHERE id=?", String::class.java, runId))
            send("$path/finish", mapOf("outcome" to "CANCELLED", "interruptions" to listOf(stale, failed)), 204)
            assertEquals(listOf(stale, failed), json.readValue(recorded(), List::class.java))
            // A finish that sends none (a client without them, or a retry) leaves what the run holds.
            send("$path/finish", mapOf("outcome" to "CANCELLED"), 204)
            assertEquals(listOf(stale, failed), json.readValue(recorded(), List::class.java))
            allowed = false
            send("$path/nodes", mapOf("evidence" to b), 403)
        }

    @Test fun `a run keeps at most fifty interruptions as a non-empty list`() =
        withStore { store, db ->
            val run = store.create(scope, "Goal", emptyList(), "interrupted", Instant.now().plusSeconds(600))
            val one = NavigationInterruption("EXECUTION_FAILED", "UNKNOWN", "a".repeat(64), "CLICK:0:e1")
            store.finish(run, "CANCELLED", List(NavigationInterruption.MAX) { one })
            assertEquals(
                NavigationInterruption.MAX,
                db.queryForObject(
                    "SELECT jsonb_array_length(interruptions) FROM pmsautomation_navigation_runs WHERE id=?",
                    Int::class.java,
                    run.id,
                ),
            )
            // The column refuses what the service never sends: an empty list or more than fifty.
            for (bad in listOf("[]", "[" + List(51) { "{}" }.joinToString(",") + "]", "{}")) {
                assertThrows(org.springframework.dao.DataIntegrityViolationException::class.java) {
                    db.update("UPDATE pmsautomation_navigation_runs SET interruptions=?::jsonb WHERE id=?", bad, run.id)
                }
            }
        }

    @Test fun `learning requires matching guard and post-action judgment and is atomic and idempotent`() =
        withStore { store, db ->
            val run = store.create(scope, "Goal", emptyList(), "start", Instant.now().plusSeconds(600))
            assertEquals(run.id, store.create(scope, "Goal", emptyList(), "start", Instant.now().plusSeconds(600)).id)
            assertThrows(
                NavigationFailure::class.java,
            ) { store.create(scope, "Different", emptyList(), "start", Instant.now().plusSeconds(600)) }
            assertThrows(
                NavigationFailure::class.java,
            ) { store.create(scope, "Goal", listOf("Mã phòng"), "start", Instant.now().plusSeconds(600)) }
            val expecting = store.create(scope, "Goal", listOf("Mã phòng", "Trạng thái"), "expecting", Instant.now().plusSeconds(600))
            assertEquals(listOf("Mã phòng", "Trạng thái"), store.run(scope.actor, expecting.id).expect)
            val a = evidence("A")
            val b = evidence("B")
            val edge = NavigationEdge(a.screen.id, b.screen.id, action)
            assertThrows(NavigationFailure::class.java) { store.learn(run, "invalid", edge, screens(a, b), "missing", "missing") }
            assertTrue(store.graph(scope).edges.isEmpty())
            val guard = store.claim(run, question(NavigationDecisionKind.GUARD, a), 20).decision
            store.answer(run, guard.id, NavigationAnswer("YES", 1.0))
            val judge = store.claim(run, question(NavigationDecisionKind.JUDGE, a, b), 20, guard.id).decision
            store.answer(run, judge.id, NavigationAnswer("VALID", 1.0))
            assertEquals(null, store.node(scope, b.screen.id))
            val otherRef = edge.copy(action = NavigationAction(frameId = 0, ref = "e2"))
            assertThrows(NavigationFailure::class.java) { store.learn(run, "bad-ref", otherRef, screens(a, b), guard.id, judge.id) }
            assertEquals(edge, store.learn(run, "learn", edge, screens(a, b), guard.id, judge.id))
            assertEquals(edge, store.learn(run, "learn", edge, screens(a, b), guard.id, judge.id))
            assertEquals(listOf(edge), store.graph(scope).edges)
            assertThrows(NavigationFailure::class.java) { store.learn(run, "reuse", edge, screens(a, b), guard.id, judge.id) }
            assertEquals(1, db.queryForObject("SELECT count(*) FROM pmsautomation_navigation_transitions", Int::class.java))
            assertEquals("", store.node(scope, b.screen.id)?.description)
            assertEquals(b.screen, store.node(scope, b.screen.id)?.screen)
            assertEquals("Screen B", store.describe(run, NavigationNode(b.screen, "Screen B")).description)
            assertEquals("Screen B", store.describe(run, NavigationNode(b.screen, "Changed")).description)
        }

    @Test fun `hover survives persistence and click approvals cannot authorize hover`() =
        withStore { store, _ ->
            val run = store.create(scope, "Goal", emptyList(), "hover-start", Instant.now().plusSeconds(600))
            val a = evidence("Menu")
            val b = evidence("Open menu")
            val hover = action.copy(kind = "HOVER")
            val edge = NavigationEdge(a.screen.id, b.screen.id, hover)
            val guard = store.claim(run, question(NavigationDecisionKind.GUARD, a).copy(action = hover), 20).decision
            store.answer(run, guard.id, NavigationAnswer("YES", 1.0))
            val clickJudge = store.claim(run, question(NavigationDecisionKind.JUDGE, a, b), 20, guard.id).decision
            store.answer(run, clickJudge.id, NavigationAnswer("VALID", 1.0))
            assertThrows(NavigationFailure::class.java) { store.learn(run, "wrong-kind", edge, screens(a, b), guard.id, clickJudge.id) }
            val judge = store.claim(run, question(NavigationDecisionKind.JUDGE, a, b).copy(action = hover), 20, guard.id).decision
            store.answer(run, judge.id, NavigationAnswer("VALID", 1.0))
            assertEquals(edge, store.learn(run, "hover-learn", edge, screens(a, b), guard.id, judge.id))
            assertEquals(listOf(edge), store.graph(scope).edges)
            assertEquals(
                "HOVER",
                store
                    .graph(scope)
                    .edges
                    .single()
                    .action.kind,
            )
        }

    @Test fun `the hotel's actors share one graph per origin while runs stay private to their actor`() =
        withStore { store, _ ->
            val run = store.create(scope, "Goal", emptyList(), "start", Instant.now().plusSeconds(600))
            store.describe(run, NavigationNode(evidence("A").screen, "Screen"))
            assertThrows(NavigationFailure::class.java) { store.run(actor.copy(id = "another"), run.id) }
            assertThrows(NavigationFailure::class.java) { store.run(actor.copy(accommodationId = "another"), run.id) }
            val staff = scope.copy(actor = actor.copy(type = "STAFF", id = "receptionist"))
            assertEquals(listOf("Screen"), store.graph(staff).nodes.map { it.description })
            // The same client request id is another actor's own run, never a replay of the owner's.
            assertNotEquals(run.id, store.create(staff, "Goal", emptyList(), "start", Instant.now().plusSeconds(600)).id)
            assertTrue(store.graph(scope.copy(origin = "https://other.example.test")).nodes.isEmpty())
            assertTrue(store.graph(scope.copy(actor = actor.copy(accommodationId = "another"))).nodes.isEmpty())
            assertThrows(NavigationFailure::class.java) {
                store.create(
                    scope.copy(origin = "https://other.example.test"),
                    "Goal",
                    emptyList(),
                    "start",
                    Instant.now().plusSeconds(600),
                )
            }
        }

    @Test fun `edges join screens, keep alternative targets and need approvals of one guarded page`() =
        withStore { store, _ ->
            val run = store.create(scope, "Goal", emptyList(), "screens", Instant.now().plusSeconds(600))
            val a = evidence("A", "12:00")
            val later = evidence("A", "12:05")
            val b = evidence("B")
            assertNotEquals(a.state, later.state)

            fun approve(
                source: NavigationEvidence,
                judged: NavigationEvidence,
                target: NavigationEvidence,
                approved: NavigationAction,
            ): Pair<String, String> {
                val guard = store.claim(run, question(NavigationDecisionKind.GUARD, source).copy(action = approved), 20).decision
                store.answer(run, guard.id, NavigationAnswer("YES", 1.0))
                val judge =
                    store
                        .claim(
                            run,
                            question(NavigationDecisionKind.JUDGE, judged, target).copy(action = approved),
                            20,
                            guard.id,
                        ).decision
                store.answer(run, judge.id, NavigationAnswer("VALID", 1.0))
                return guard.id to judge.id
            }
            val (guard, judge) = approve(a, later, b, action)
            assertThrows(NavigationFailure::class.java) {
                store.learn(run, "other-page", NavigationEdge(a.screen.id, b.screen.id, action), screens(a, b), guard, judge)
            }
            val (sameGuard, sameJudge) = approve(a, a, b, action)
            assertThrows(NavigationFailure::class.java) {
                store.learn(
                    run,
                    "wrong-target",
                    NavigationEdge(a.screen.id, evidence("C").screen.id, action),
                    screens(a, evidence("C")),
                    sameGuard,
                    sameJudge,
                )
            }
            val first = NavigationEdge(a.screen.id, b.screen.id, action)
            store.learn(run, "first", first, screens(a, b), sameGuard, sameJudge)
            val link = action.copy(ref = "e1", locator = """{"role":"link","strategies":[["name","link","B"]],"version":"target-v2"}""")
            val (linkGuard, linkJudge) = approve(later, later, b, link)
            val second = NavigationEdge(a.screen.id, b.screen.id, link)
            store.learn(run, "second", second, screens(a, b), linkGuard, linkJudge)
            assertEquals(setOf(first, second), store.graph(scope).edges.toSet())
            val (againGuard, againJudge) = approve(a, a, b, action.copy(ref = "e1"))
            store.learn(run, "again", first, screens(a, b), againGuard, againJudge)
            assertEquals(2, store.graph(scope).edges.size)
            val (bareGuard, bareJudge) = approve(a, a, b, action.copy(locator = null))
            assertThrows(NavigationFailure::class.java) {
                store.learn(run, "live-only", first.copy(action = action.copy(locator = null)), screens(a, b), bareGuard, bareJudge)
            }
        }

    @Test fun `concurrent model claims charge once and cannot exceed server budget`() =
        withStore { store, db ->
            val run = store.create(scope, "Goal", emptyList(), "start", Instant.now().plusSeconds(600))
            val question = question(NavigationDecisionKind.GOAL, evidence("A"))
            val gate = CountDownLatch(1)
            val pool = Executors.newFixedThreadPool(2)
            try {
                val futures =
                    (1..2).map {
                        pool.submit(
                            Callable {
                                gate.await()
                                runCatching { store.claim(run, question, 1) }.getOrNull()
                            },
                        )
                    }
                gate.countDown()
                val claims = futures.map { it.get(10, TimeUnit.SECONDS) }
                assertEquals(1, claims.count { it?.acquired == true })
                val decision = claims.first { it != null }!!.decision
                store.answer(run, decision.id, NavigationAnswer("NO", 1.0))
                assertFalse(store.claim(run, question, 1).acquired)
                assertEquals(
                    1,
                    db.queryForObject("SELECT model_calls FROM pmsautomation_navigation_runs WHERE id=?", Int::class.java, run.id),
                )
                assertThrows(NavigationFailure::class.java) { store.claim(run, question.copy(requestId = "another"), 1) }
                assertThrows(NavigationFailure::class.java) { store.claim(run, question.copy(context = "changed"), 1) }
            } finally {
                pool.shutdownNow()
            }
        }

    @Test fun `ended or expired runs cannot learn and reached requires goal evidence`() =
        withStore { store, _ ->
            val run = store.create(scope, "Goal", emptyList(), "start", Instant.now().plusSeconds(600))
            assertThrows(NavigationFailure::class.java) { store.finish(run, "REACHED", emptyList()) }
            val decision = store.claim(run, question(NavigationDecisionKind.GOAL, evidence("Goal")), 10).decision
            store.answer(run, decision.id, NavigationAnswer("YES", 1.0))
            store.finish(run, "REACHED", emptyList())
            store.finish(run, "REACHED", emptyList())
            assertThrows(NavigationFailure::class.java) { store.claim(run, question(NavigationDecisionKind.GOAL, evidence("A")), 10) }
            val expired = store.create(scope, "Goal", emptyList(), "expired", Instant.now().minusSeconds(1))
            assertThrows(NavigationFailure::class.java) { store.describe(expired, NavigationNode(evidence("A").screen, "A")) }
        }

    @Test fun `cache descriptor survives persistence and cannot be replaced after approval`() =
        withStore { store, db ->
            val run = store.create(scope, "Goal", emptyList(), "locator-start", Instant.now().plusSeconds(600))
            val a = evidence("A")
            val b = evidence("B")
            val described = action.copy(locator = """{"role":"button","strategies":[["name","button","A"]],"version":"target-v2"}""")
            val edge = NavigationEdge(a.screen.id, b.screen.id, described)
            val guard = store.claim(run, question(NavigationDecisionKind.GUARD, a).copy(action = described), 20).decision
            store.answer(run, guard.id, NavigationAnswer("YES", 1.0))
            val judge = store.claim(run, question(NavigationDecisionKind.JUDGE, a, b).copy(action = described), 20, guard.id).decision
            store.answer(run, judge.id, NavigationAnswer("VALID", 1.0))
            assertThrows(NavigationFailure::class.java) {
                store.learn(run, "forged-locator", edge.copy(action = described.copy(locator = "{}")), screens(a, b), guard.id, judge.id)
            }
            assertEquals(edge, store.learn(run, "locator-learn", edge, screens(a, b), guard.id, judge.id))
            assertEquals(
                described.locator,
                store
                    .graph(scope)
                    .edges
                    .single()
                    .action.locator,
            )
            assertEquals(
                described.locator,
                db.queryForObject("SELECT locator FROM pmsautomation_navigation_transitions", String::class.java),
            )
        }

    @Test fun `tickets approve one guarded action until they expire or rotate and judges must name their guard`() =
        withStore { store, _ ->
            val run = store.create(scope, "Goal", emptyList(), "tickets", Instant.now().plusSeconds(600))
            val a = evidence("A")
            val b = evidence("B")
            val now = Instant.now()
            val guard = store.claim(run, question(NavigationDecisionKind.GUARD, a), 20).decision
            assertThrows(NavigationFailure::class.java) { store.ticket(run, guard.id, "1".repeat(64), now.plusSeconds(60)) }
            store.answer(run, guard.id, NavigationAnswer("YES", 1.0))
            store.ticket(run, guard.id, "1".repeat(64), now.plusSeconds(60))
            assertEquals(guard.id, store.approval(run, "1".repeat(64), a.state, action, now))
            assertEquals(null, store.approval(run, "1".repeat(64), evidence("A", "later").state, action, now))
            assertEquals(null, store.approval(run, "1".repeat(64), a.state, action.copy(kind = "HOVER"), now))
            assertEquals(null, store.approval(run, "1".repeat(64), a.state, action, now.plusSeconds(61)))
            store.ticket(run, guard.id, "2".repeat(64), now.plusSeconds(60))
            assertEquals(null, store.approval(run, "1".repeat(64), a.state, action, now))
            assertEquals(guard.id, store.approval(run, "2".repeat(64), a.state, action, now))
            val denied = store.claim(run, question(NavigationDecisionKind.GUARD, a), 20).decision
            store.answer(run, denied.id, NavigationAnswer("NO", 1.0))
            assertThrows(NavigationFailure::class.java) { store.ticket(run, denied.id, "3".repeat(64), now.plusSeconds(60)) }
            // A Judge recorded under another Guard cannot teach this Guard's edge.
            val other = store.claim(run, question(NavigationDecisionKind.GUARD, a), 20).decision
            store.answer(run, other.id, NavigationAnswer("YES", 1.0))
            val judge = store.claim(run, question(NavigationDecisionKind.JUDGE, a, b), 20, other.id).decision
            store.answer(run, judge.id, NavigationAnswer("VALID", 1.0))
            val edge = NavigationEdge(a.screen.id, b.screen.id, action)
            assertThrows(NavigationFailure::class.java) { store.learn(run, "mixed", edge, screens(a, b), guard.id, judge.id) }
            assertEquals(edge, store.learn(run, "own", edge, screens(a, b), other.id, judge.id))
        }

    @Test fun `retention deletes old runs with their decisions and unused old screens but keeps the learned graph`() =
        withStore { store, db ->
            val old = store.create(scope, "Goal", emptyList(), "old", Instant.now().plusSeconds(600))
            val a = evidence("A")
            val b = evidence("B")
            val guard = store.claim(old, question(NavigationDecisionKind.GUARD, a), 20).decision
            store.answer(old, guard.id, NavigationAnswer("YES", 1.0))
            val judge = store.claim(old, question(NavigationDecisionKind.JUDGE, a, b), 20, guard.id).decision
            store.answer(old, judge.id, NavigationAnswer("VALID", 1.0))
            store.learn(old, "learn", NavigationEdge(a.screen.id, b.screen.id, action), screens(a, b), guard.id, judge.id)
            store.describe(old, NavigationNode(evidence("Unused").screen, "Unused"))
            store.describe(old, NavigationNode(evidence("Recent").screen, "Recent"))
            val recent = store.create(scope, "Goal", emptyList(), "recent", Instant.now().plusSeconds(600))
            store.claim(recent, question(NavigationDecisionKind.GOAL, a), 20)
            db.update("UPDATE pmsautomation_navigation_runs SET created_at = now() - interval '40 days' WHERE id=?", old.id)
            db.update(
                "UPDATE pmsautomation_navigation_nodes SET updated_at = now() - interval '40 days' WHERE screen <> ?",
                evidence("Recent").screen.id,
            )
            val cutoff = Instant.now().minusSeconds(30L * 24 * 3600)
            assertEquals(5, store.purge(cutoff, cutoff))
            assertEquals(listOf(recent.id), db.queryForList("SELECT id FROM pmsautomation_navigation_runs", String::class.java))
            assertEquals(1, db.queryForObject("SELECT count(*) FROM pmsautomation_navigation_decisions", Int::class.java))
            assertEquals(0, db.queryForObject("SELECT count(*) FROM pmsautomation_navigation_transitions", Int::class.java))
            assertEquals(1, store.graph(scope).edges.size)
            assertEquals(
                setOf(a.screen.id, b.screen.id, evidence("Recent").screen.id),
                store
                    .graph(scope)
                    .nodes
                    .map { it.screen.id }
                    .toSet(),
            )
            assertEquals(0, store.purge(cutoff, cutoff))
        }

    @Test fun `a record's row clears the lower Guard bar only in a list the run found and read`() =
        withStore { store, _ ->
            val json = jacksonObjectMapper()
            val bars = mutableListOf<GuardBar?>()
            val access =
                object : NavigationAccess {
                    override fun current(accommodationId: String) = NavigationGrant(actor, NavigationPurpose.entries.toSet())
                }
            val service =
                NavigationService(
                    access,
                    store,
                    object : NavigationDecisionModel {
                        override fun decide(
                            goal: String,
                            expect: List<String>,
                            question: NavigationQuestion,
                            guard: GuardBar?,
                        ): NavigationAnswer {
                            if (question.kind == NavigationDecisionKind.GUARD) bars += guard
                            return when (question.kind) {
                                NavigationDecisionKind.FIELD -> NavigationAnswer(question.choices.first().id, 1.0)
                                else -> NavigationAnswer("YES", 1.0)
                            }
                        }
                    },
                    object : NavigationDescriptionModel {
                        override fun describe(
                            evidence: NavigationEvidence,
                            previous: String?,
                        ) = "Observed screen"
                    },
                    Clock.systemUTC(),
                    NavigationLimits(),
                )
            val mvc =
                MockMvcBuilders
                    .standaloneSetup(NavigationController(service, NavigationWebMapper(json)))
                    .setControllerAdvice(NavigationExceptionHandler())
                    .setMessageConverters(MappingJackson2HttpMessageConverter(json))
                    .build()
            val runs = "/api/pms-automation/accommodations/navigation-hotel/runs"

            fun send(
                path: String,
                value: Any,
            ): com.fasterxml.jackson.databind.JsonNode {
                val response =
                    mvc
                        .perform(post(path).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(value)))
                        .andReturn()
                        .response
                assertEquals(200, response.status, response.contentAsString)
                return json.readTree(response.contentAsString)
            }
            val run = send(runs, mapOf("origin" to scope.origin, "goal" to "Open rooms", "requestId" to "rows")).path("id").asText()

            fun decide(
                kind: String,
                source: Map<String, Any>,
                extra: Map<String, Any> = emptyMap(),
            ) = send(
                "$runs/$run/decisions",
                mapOf("requestId" to UUID.randomUUID().toString(), "kind" to kind, "source" to source, "context" to "observed") + extra,
            )

            fun guard(
                source: Map<String, Any>,
                ref: String,
                kind: String = "CLICK",
            ): GuardBar? {
                decide("GUARD", source, mapOf("action" to mapOf("kind" to kind, "frameId" to 0, "ref" to ref)))
                return bars.last()
            }
            val grid = listOf("grid" to "Data table")
            // A table's header row, a record's row holding only its cell, one holding a button beside its cell, one
            // whose first cell holds only its selection box (as KiotViet's lists), and one with a checkbox in another cell.
            val rows =
                """{"name":"Data table","role":"grid","children":""" +
                    """[{"role":"row","children":[{"name":"Tên phòng","role":"columnheader"}]},""" +
                    """{"name":"P101","ref":"e1","role":"row","children":[{"name":"P101","role":"gridcell"}]},""" +
                    """{"name":"P102","ref":"e2","role":"row","children":[{"name":"P102","role":"gridcell"},""" +
                    """{"name":"Sửa","ref":"e3","role":"button"}]},""" +
                    """{"name":"P103","ref":"e4","role":"row","children":[{"role":"gridcell","children":""" +
                    """[{"ref":"e5","role":"checkbox"}]},{"name":"P103","role":"gridcell"}]},""" +
                    """{"name":"P104","ref":"e6","role":"row","children":[{"name":"P104","role":"gridcell"},""" +
                    """{"role":"gridcell","children":[{"ref":"e7","role":"checkbox"}]}]}]}"""
            val rooms =
                page("""[{"level":1,"name":"Rooms","role":"heading"},$rows]""", "e1" to grid, "e2" to grid, "e4" to grid, "e6" to grid)
            val other = page("""[{"level":1,"name":"Other","role":"heading"},$rows]""", "e1" to grid)
            // The same table deep inside a form, past the four ancestors a candidate names.
            val deep = (1..4).fold(rows) { inner, _ -> """{"role":"generic","children":[$inner]}""" }
            val filtered =
                page(
                    """[{"name":"Bộ lọc","role":"form","children":[$deep]}]""",
                    "e1" to listOf("generic" to "", "generic" to "", "generic" to "", "grid" to "Data table"),
                )
            val field = mapOf("field" to "ROOM_NAME", "choices" to listOf(mapOf("id" to "c0", "description" to "Tên phòng: P101")))
            // Not yet the run's list: neither its goal found nor a field read there.
            assertEquals(GuardBar.CLICK, guard(rooms, "e1"))
            decide("GOAL", rooms)
            assertEquals(GuardBar.CLICK, guard(rooms, "e1"))
            decide("FIELD", rooms, field)
            // The list the run found and read: its record's row, and nothing else, clears the lower bar.
            assertEquals(GuardBar.RECORD_ROW, guard(rooms, "e1"))
            assertEquals(GuardBar.CLICK, guard(rooms, "e2"))
            // A selection box alone in the first cell is not the record's control; a checkbox elsewhere in it is.
            assertEquals(GuardBar.RECORD_ROW, guard(rooms, "e4"))
            assertEquals(GuardBar.CLICK, guard(rooms, "e6"))
            assertEquals(GuardBar.HOVER, guard(rooms, "e1", "HOVER"))
            // Another screen's list is not the one read.
            assertEquals(GuardBar.CLICK, guard(other, "e1"))
            // A list read inside a form keeps the click bar, however deep the form lies.
            decide("GOAL", filtered)
            decide("FIELD", filtered, field)
            assertEquals(GuardBar.CLICK, guard(filtered, "e1"))
        }

    @Test fun `the list a run reads answers its goal check and the Judges that stay on it without the model`() =
        withStore { store, _ ->
            val json = jacksonObjectMapper()
            val asked = mutableListOf<NavigationDecisionKind>()
            val access =
                object : NavigationAccess {
                    override fun current(accommodationId: String) = NavigationGrant(actor, NavigationPurpose.entries.toSet())
                }
            val service =
                NavigationService(
                    access,
                    store,
                    object : NavigationDecisionModel {
                        override fun decide(
                            goal: String,
                            expect: List<String>,
                            question: NavigationQuestion,
                            guard: GuardBar?,
                        ): NavigationAnswer {
                            asked += question.kind
                            return when (question.kind) {
                                NavigationDecisionKind.FIELD -> NavigationAnswer(question.choices.first().id, 1.0)
                                NavigationDecisionKind.JUDGE -> NavigationAnswer("UNCERTAIN", 0.6)
                                else -> NavigationAnswer("YES", 1.0)
                            }
                        }
                    },
                    object : NavigationDescriptionModel {
                        override fun describe(
                            evidence: NavigationEvidence,
                            previous: String?,
                        ) = "Observed screen"
                    },
                    Clock.systemUTC(),
                    NavigationLimits(),
                )
            val mvc =
                MockMvcBuilders
                    .standaloneSetup(NavigationController(service, NavigationWebMapper(json)))
                    .setControllerAdvice(NavigationExceptionHandler())
                    .setMessageConverters(MappingJackson2HttpMessageConverter(json))
                    .build()
            val runs = "/api/pms-automation/accommodations/navigation-hotel/runs"

            fun send(
                path: String,
                value: Any,
            ): com.fasterxml.jackson.databind.JsonNode {
                val response =
                    mvc
                        .perform(post(path).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(value)))
                        .andReturn()
                        .response
                assertEquals(200, response.status, response.contentAsString)
                return json.readTree(response.contentAsString)
            }
            val run = send(runs, mapOf("origin" to scope.origin, "goal" to "Open rooms", "requestId" to "reading")).path("id").asText()

            fun decide(
                kind: String,
                source: Map<String, Any>,
                extra: Map<String, Any> = emptyMap(),
            ) = send(
                "$runs/$run/decisions",
                mapOf("requestId" to UUID.randomUUID().toString(), "kind" to kind, "source" to source, "context" to "observed") + extra,
            )

            // The row clicked opens or closes its record's detail, shown in a row of its own under it.
            fun judge(
                source: Map<String, Any>,
                target: Map<String, Any>,
            ): com.fasterxml.jackson.databind.JsonNode {
                val click = mapOf("kind" to "CLICK", "frameId" to 0, "ref" to "e1")
                val ticket = decide("GUARD", source, mapOf("action" to click)).path("ticket").asText()
                return decide("JUDGE", source, mapOf("action" to click, "target" to target, "ticket" to ticket))
            }
            val grid = listOf("grid" to "Data table")
            val header = """{"role":"row","children":[{"name":"Tên phòng","role":"columnheader"}]}"""
            val record = """{"name":"P101","ref":"e1","role":"row","children":[{"name":"P101","role":"gridcell"}]}"""
            val detail = """{"role":"row","children":[{"role":"gridcell","children":[{"name":"Sức chứa","role":"generic"}]}]}"""
            val list =
                page(
                    """[{"level":1,"name":"Rooms","role":"heading"},{"name":"Data table","role":"grid","children":[$header,$record]}]""",
                    "e1" to grid,
                )
            val opened =
                page(
                    """[{"level":1,"name":"Rooms","role":"heading"},{"name":"Data table","role":"grid","children":[$header,$record,$detail]}]""",
                    "e1" to grid,
                )
            val other =
                page(
                    """[{"level":1,"name":"Other","role":"heading"},{"name":"Data table","role":"grid","children":[$header,$record]}]""",
                    "e1" to grid,
                )
            assertEquals(json.valueToTree<com.fasterxml.jackson.databind.JsonNode>(list["screen"]), json.valueToTree(opened["screen"]))
            val field = mapOf("field" to "ROOM_NAME", "choices" to listOf(mapOf("id" to "c0", "description" to "Tên phòng: P101")))

            // Not yet the run's list: the goal check and a Judge on it are the model's.
            assertTrue(decide("GOAL", list).path("charged").booleanValue())
            assertEquals("UNCERTAIN", judge(list, opened).path("answer").asText())
            decide("FIELD", list, field)
            asked.clear()
            // The list it found and read: a record's detail opened and closed again stays on it, and so does its goal.
            val open = judge(list, opened)
            assertEquals("VALID", open.path("answer").asText())
            assertFalse(open.path("charged").booleanValue())
            val goal = decide("GOAL", opened)
            assertEquals("YES", goal.path("answer").asText())
            assertFalse(goal.path("charged").booleanValue())
            val close = judge(opened, list)
            assertEquals("VALID", close.path("answer").asText())
            assertFalse(close.path("charged").booleanValue())
            assertEquals(listOf(NavigationDecisionKind.GUARD, NavigationDecisionKind.GUARD), asked)
            // An action that leaves the list is asked as before, and so is the goal on another screen.
            val away = judge(list, other)
            assertEquals("UNCERTAIN", away.path("answer").asText())
            assertTrue(away.path("charged").booleanValue())
            assertTrue(decide("GOAL", other).path("charged").booleanValue())
        }

    @Test fun `a confirmed recipe answers a recipe run's decisions without the model and stops at drift`() =
        withStore { store, db ->
            val json = jacksonObjectMapper()
            var modelCalls = 0
            var purposes = NavigationPurpose.entries.toSet()
            val access =
                object : NavigationAccess {
                    override fun current(accommodationId: String) = NavigationGrant(actor, purposes)
                }
            val service =
                NavigationService(
                    access,
                    store,
                    object : NavigationDecisionModel {
                        override fun decide(
                            goal: String,
                            expect: List<String>,
                            question: NavigationQuestion,
                            guard: GuardBar?,
                        ): NavigationAnswer {
                            modelCalls++
                            return when (question.kind) {
                                NavigationDecisionKind.JUDGE -> NavigationAnswer("VALID", 1.0)

                                // A FIELD question names its field in the server's words; the column it shows is picked.
                                NavigationDecisionKind.FIELD -> NavigationAnswer(question.choices.first().id, 1.0)

                                else -> NavigationAnswer("YES", 1.0)
                            }
                        }
                    },
                    object : NavigationDescriptionModel {
                        override fun describe(
                            evidence: NavigationEvidence,
                            previous: String?,
                        ) = "Observed screen"
                    },
                    Clock.systemUTC(),
                    NavigationLimits(),
                )
            val mapper = NavigationWebMapper(json)
            val mvc =
                MockMvcBuilders
                    .standaloneSetup(
                        NavigationController(service, mapper),
                        NavigationRecipeController(NavigationRecipeService(access, store), mapper),
                    ).setControllerAdvice(NavigationExceptionHandler())
                    .setMessageConverters(MappingJackson2HttpMessageConverter(json))
                    .build()
            val hotel = "/api/pms-automation/accommodations/navigation-hotel"

            fun send(
                path: String,
                value: Any,
                status: Int = 200,
            ): com.fasterxml.jackson.databind.JsonNode {
                val response =
                    mvc
                        .perform(post(path).contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(value)))
                        .andReturn()
                        .response
                assertEquals(status, response.status, response.contentAsString)
                return if (response.contentAsString.isBlank()) json.nullNode() else json.readTree(response.contentAsString)
            }
            val a = request("A")
            val b = request("B")
            val c = request("C")
            val id = { page: Map<String, Any> -> (page["screen"] as Map<*, *>)["id"] as String }
            val target = """{"role":"button","strategies":[["name","button","Open"],["scoped","button","Open",""]],"version":"target-v2"}"""
            val action = mapOf("kind" to "CLICK", "frameId" to 0, "ref" to "e1", "locator" to target)

            fun decide(
                run: String,
                kind: String,
                source: Map<String, Any>,
                extra: Map<String, Any> = emptyMap(),
                status: Int = 200,
            ) = send(
                "$hotel/runs/$run/decisions",
                mapOf("requestId" to UUID.randomUUID().toString(), "kind" to kind, "source" to source, "context" to "observed") + extra,
                status,
            )
            // Jev learns A -> B with the model.
            val learning =
                send(
                    "$hotel/runs",
                    mapOf("origin" to scope.origin, "goal" to "Open B", "requestId" to "learn"),
                ).path("id").asText()
            send("$hotel/runs/$learning/nodes", mapOf("evidence" to a))
            val guard = decide(learning, "GUARD", a, mapOf("action" to action))
            val judge = decide(learning, "JUDGE", a, mapOf("target" to b, "action" to action, "ticket" to guard.path("ticket").asText()))
            send(
                "$hotel/runs/$learning/transitions",
                mapOf(
                    "requestId" to "edge",
                    "source" to id(a),
                    "target" to id(b),
                    "action" to action,
                    "guardDecisionId" to guard.path("id").asText(),
                    "judgeDecisionId" to judge.path("id").asText(),
                    "sourceScreen" to a["screen"]!!,
                    "targetScreen" to b["screen"]!!,
                ),
            )
            send("$hotel/runs/$learning/nodes", mapOf("evidence" to b))
            // On the goal screen the learning run asks which column shows each field of the section.
            val columns = mapOf("choices" to listOf(mapOf("id" to "c0", "description" to "Tên phòng: 101, 102")))
            assertEquals("c0", decide(learning, "FIELD", b, columns + ("field" to "ROOM_NAME")).path("answer").asText())
            assertEquals(
                1,
                db.queryForObject("SELECT count(*) FROM pmsautomation_navigation_decisions WHERE kind='FIELD'", Int::class.java),
            )
            // A FIELD question names exactly one known field, and only a FIELD question names one.
            decide(learning, "FIELD", b, columns, status = 400)
            decide(learning, "FIELD", b, columns + ("field" to "GUEST_NAME"), status = 400)
            decide(learning, "GOAL", b, mapOf("field" to "ROOM_NAME"), status = 400)
            decide(learning, "FIELD", b, mapOf("field" to "ROOM_NAME"), status = 400)
            val learned = modelCalls
            // The learned sections become a draft; the server copies the route from the graph.
            val section =
                mapOf(
                    "name" to "ROOMS",
                    "goal" to "Open B",
                    "expect" to listOf("Tên phòng"),
                    "entry" to id(a),
                    "entryUrl" to "${scope.origin}/app",
                    "screen" to id(b),
                    "read" to """{"columns":{"name":"Tên phòng"}}""",
                    "actions" to listOf(mapOf("kind" to "CLICK", "locator" to target)),
                )
            val draft = send("$hotel/recipes", mapOf("origin" to scope.origin, "sections" to listOf(section)))
            assertEquals("DRAFT", draft.path("status").asText())
            assertEquals(
                "${scope.origin}/app",
                draft
                    .path("sections")
                    .path(0)
                    .path("entryUrl")
                    .asText(),
            )
            // An entry address on another origin is refused.
            send(
                "$hotel/recipes",
                mapOf(
                    "origin" to scope.origin,
                    "sections" to listOf(section + ("entryUrl" to "https://other.example.test/app")),
                ),
                400,
            )
            assertEquals(listOf(id(a) to id(b)), draft.path("routes").map { it.path("source").asText() to it.path("target").asText() })
            // A section whose screen the graph cannot reach is not a recipe.
            send(
                "$hotel/recipes",
                mapOf("origin" to scope.origin, "sections" to listOf(section + ("entry" to id(b)) + ("screen" to id(a)))),
                409,
            )
            val version = draft.path("version").asInt()
            // Confirmation names the exact content; a draft not yet confirmed cannot run.
            send("$hotel/recipes/$version/confirm", mapOf("origin" to scope.origin, "hash" to "0".repeat(64)), 409)
            val start = mapOf("origin" to scope.origin, "goal" to "Open B", "expect" to listOf("Tên phòng"), "recipe" to version)
            send("$hotel/runs", start + ("requestId" to "early"), 409)
            val active = send("$hotel/recipes/$version/confirm", mapOf("origin" to scope.origin, "hash" to draft.path("hash").asText()))
            assertEquals("ACTIVE", active.path("status").asText())
            // A recipe run's goal and facts are a section's.
            send("$hotel/runs", start + ("goal" to "Open C") + ("requestId" to "other-goal"), 400)
            send("$hotel/runs", start + ("expect" to listOf("Khác")) + ("requestId" to "other-facts"), 400)
            // Reading by the active recipe is the PMS sync permission; learning, drafting and confirming are onboarding.
            purposes = setOf(NavigationPurpose.READ)
            val reader = send("$hotel/runs", start + ("requestId" to "reader")).path("id").asText()
            assertEquals("NO", decide(reader, "GOAL", a).path("answer").asText())
            val listed = mvc.perform(get("$hotel/recipes").param("origin", scope.origin)).andReturn().response
            assertEquals(200, listed.status)
            assertEquals(listOf("ACTIVE"), json.readTree(listed.contentAsString).map { it.path("status").asText() })
            send("$hotel/runs", mapOf("origin" to scope.origin, "goal" to "Open B", "requestId" to "reader-learn"), 403)
            decide(learning, "GOAL", a, status = 403)
            send("$hotel/recipes", mapOf("origin" to scope.origin, "sections" to listOf(section)), 403)
            send("$hotel/recipes/$version/confirm", mapOf("origin" to scope.origin, "hash" to draft.path("hash").asText()), 403)
            purposes = setOf(NavigationPurpose.ONBOARD)
            send("$hotel/runs", start + ("requestId" to "onboarder"), 403)
            decide(reader, "GOAL", a, status = 403)
            purposes = NavigationPurpose.entries.toSet()
            val started = send("$hotel/runs", start + ("requestId" to "read"))
            assertEquals(version, started.path("recipe").asInt())
            val run = started.path("id").asText()
            // The run's graph is the recipe's, and every decision on its route is answered without the model.
            val graph =
                json.readTree(
                    mvc
                        .perform(get("$hotel/runs/$run/graph"))
                        .andReturn()
                        .response.contentAsString,
                )
            assertEquals(setOf(id(a), id(b)), graph.path("nodes").map { it.path("screen").asText() }.toSet())
            assertEquals("Observed screen", send("$hotel/runs/$run/nodes", mapOf("evidence" to a)).path("description").asText())
            assertEquals("NO", decide(run, "GOAL", a).path("answer").asText())
            val heading = listOf(id(a), id(b)).map { mapOf("id" to it, "description" to "screen") }
            assertEquals(id(b), decide(run, "FRONTIER", a, mapOf("choices" to heading)).path("answer").asText())
            val approved = decide(run, "GUARD", a, mapOf("action" to action))
            assertEquals("YES", approved.path("answer").asText())
            assertFalse(approved.path("charged").booleanValue())
            val judged = decide(run, "JUDGE", a, mapOf("target" to b, "action" to action, "ticket" to approved.path("ticket").asText()))
            assertEquals("VALID", judged.path("answer").asText())
            assertEquals("YES", decide(run, "GOAL", b).path("answer").asText())
            // The section's in-screen action (the next page) keeps the run on its screen.
            val next = decide(run, "GUARD", b, mapOf("action" to action))
            assertEquals("YES", next.path("answer").asText())
            assertEquals(learned, modelCalls)
            assertEquals(0, db.queryForObject("SELECT model_calls FROM pmsautomation_navigation_runs WHERE id=?", Int::class.java, run))

            // Anything off the recipe is drift: an unknown screen, a choice the model would make, a screen nobody described.
            fun reason(drift: com.fasterxml.jackson.databind.JsonNode): String {
                assertEquals("NAVIGATION_RECIPE_DRIFT", drift.path("code").asText())
                return drift.path("params").path("reason").asText()
            }
            assertEquals("SCREEN_UNKNOWN", reason(decide(run, "GOAL", c, status = 409)))
            assertEquals(
                "DECISION_UNEXPECTED",
                reason(
                    decide(
                        run,
                        "EXPLORE",
                        a,
                        mapOf("choices" to listOf(mapOf("id" to "CLICK:0:e1", "description" to "Open"))),
                        status = 409,
                    ),
                ),
            )
            assertEquals("SCREEN_UNKNOWN", reason(send("$hotel/runs/$run/nodes", mapOf("evidence" to c), 409)))
            // A recipe run reads by its stored columns and asks for none.
            assertEquals(
                "DECISION_UNEXPECTED",
                reason(
                    decide(
                        run,
                        "FIELD",
                        b,
                        mapOf(
                            "choices" to listOf(mapOf("id" to "c0", "description" to "Tên phòng")),
                            "field" to "ROOM_NAME",
                        ),
                        status = 409,
                    ),
                ),
            )
            // A stored target this page no longer gives its control is drift in a recipe run, a bad request in a learning one.
            val changed = action + ("locator" to """{"role":"button","strategies":[["name","button","Open"]],"version":"target-v2"}""")
            assertEquals("TARGET_CHANGED", reason(decide(run, "GUARD", a, mapOf("action" to changed), status = 409)))
            assertEquals(
                "NAVIGATION_INVALID_INPUT",
                decide(learning, "GUARD", a, mapOf("action" to changed), status = 400).path("code").asText(),
            )
            // A recipe run never writes the graph: it learns only from exploration.
            assertEquals(
                "NAVIGATION_RECIPE_READ_ONLY",
                send(
                    "$hotel/runs/$run/transitions",
                    mapOf(
                        "requestId" to "replayed",
                        "source" to id(a),
                        "target" to id(b),
                        "action" to action,
                        "guardDecisionId" to approved.path("id").asText(),
                        "judgeDecisionId" to judged.path("id").asText(),
                        "sourceScreen" to a["screen"]!!,
                        "targetScreen" to b["screen"]!!,
                    ),
                    409,
                ).path("code").asText(),
            )
            assertEquals(learned, modelCalls)
            // A newer confirmed recipe retires this one: a run started on the old version is refused, a running one keeps it.
            val newer = send("$hotel/recipes", mapOf("origin" to scope.origin, "sections" to listOf(section + ("read" to "{}"))))
            send(
                "$hotel/recipes/${newer.path("version").asInt()}/confirm",
                mapOf(
                    "origin" to scope.origin,
                    "hash" to newer.path("hash").asText(),
                ),
            )
            send("$hotel/runs", start + ("requestId" to "stale"), 409)
            assertEquals("YES", decide(run, "GOAL", b).path("answer").asText())
            assertEquals(
                listOf("RETIRED", "ACTIVE"),
                db.queryForList("SELECT status FROM pmsautomation_recipes ORDER BY version", String::class.java),
            )
        }

    @Test fun `one draft and one active recipe per scope, retired recipes purged once no run reads them`() =
        withStore { store, db ->
            val a = evidence("A")
            val b = evidence("B")
            val run = store.create(scope, "Goal", emptyList(), "learn", Instant.now().plusSeconds(600))
            val guard = store.claim(run, question(NavigationDecisionKind.GUARD, a), 20).decision
            store.answer(run, guard.id, NavigationAnswer("YES", 1.0))
            val judge = store.claim(run, question(NavigationDecisionKind.JUDGE, a, b), 20, guard.id).decision
            store.answer(run, judge.id, NavigationAnswer("VALID", 1.0))
            store.learn(run, "learn", NavigationEdge(a.screen.id, b.screen.id, action), screens(a, b), guard.id, judge.id)
            val section = RecipeSection(RecipeSectionName.ROOMS, "Goal", emptyList(), a.screen.id, "${scope.origin}/app", b.screen.id, "{}")
            val body = RecipeBody.of(listOf(section), store.graph(scope))
            val first = store.draft(scope, body)
            // A new draft replaces the earlier one; drafts follow the scope's confirmed versions.
            val second = store.draft(scope, body.copy(sections = listOf(section.copy(read = """{"x":1}"""))))
            assertEquals(listOf(second), store.recipes(scope))
            assertEquals(first.version, second.version)
            assertThrows(NavigationFailure::class.java) { store.confirm(scope, second.version, first.body.hash()) }
            val active = store.confirm(scope, second.version, second.body.hash())
            assertEquals(NavigationRecipe(second.version, RecipeStatus.ACTIVE, second.body), active)
            assertEquals(second.body, store.recipe(scope, second.version)?.body)
            assertThrows(NavigationFailure::class.java) { store.confirm(scope, second.version, second.body.hash()) }
            val reading = store.create(scope, "Goal", emptyList(), "read", Instant.now().plusSeconds(600), second.version)
            assertEquals(second.version, store.run(actor, reading.id).recipe)
            val third = store.draft(scope, body)
            store.confirm(scope, third.version, third.body.hash())
            assertEquals(listOf(RecipeStatus.ACTIVE), store.recipes(scope).map { it.status })
            val cutoff = Instant.now().minusSeconds(30L * 24 * 3600)
            // The retired recipe stays while a run reads by it.
            store.purge(cutoff, cutoff)
            assertEquals(RecipeStatus.RETIRED, store.recipe(scope, second.version)?.status)
            db.update("UPDATE pmsautomation_navigation_runs SET created_at = now() - interval '40 days'")
            store.purge(cutoff, cutoff)
            assertEquals(null, store.recipe(scope, second.version))
            assertEquals(RecipeStatus.ACTIVE, store.recipe(scope, third.version)?.status)
        }
}
