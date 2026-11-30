package com.diid.stayflow.pmsautomation.adapter.outbound.persistence

import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailure
import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailureKind
import com.diid.stayflow.pmsautomation.domain.model.NavigationAction
import com.diid.stayflow.pmsautomation.domain.model.NavigationActor
import com.diid.stayflow.pmsautomation.domain.model.NavigationAnswer
import com.diid.stayflow.pmsautomation.domain.model.NavigationClaim
import com.diid.stayflow.pmsautomation.domain.model.NavigationDecisionKind
import com.diid.stayflow.pmsautomation.domain.model.NavigationEdge
import com.diid.stayflow.pmsautomation.domain.model.NavigationGraph
import com.diid.stayflow.pmsautomation.domain.model.NavigationInterruption
import com.diid.stayflow.pmsautomation.domain.model.NavigationNode
import com.diid.stayflow.pmsautomation.domain.model.NavigationQuestion
import com.diid.stayflow.pmsautomation.domain.model.NavigationRecipe
import com.diid.stayflow.pmsautomation.domain.model.NavigationRun
import com.diid.stayflow.pmsautomation.domain.model.NavigationScope
import com.diid.stayflow.pmsautomation.domain.model.NavigationScreen
import com.diid.stayflow.pmsautomation.domain.model.RecipeBody
import com.diid.stayflow.pmsautomation.domain.model.RecipeStatus
import com.diid.stayflow.pmsautomation.domain.model.StoredNavigationDecision
import com.diid.stayflow.pmsautomation.domain.model.navigationHash
import com.diid.stayflow.pmsautomation.domain.port.outbound.NavigationRepository
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.readValue
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.support.TransactionTemplate
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

private const val PURGE_PAGE = 500

class JdbcNavigationRepository(
    private val db: JdbcTemplate,
    private val tx: TransactionTemplate,
    private val json: ObjectMapper,
) : NavigationRepository {
    private fun id() = UUID.randomUUID().toString()

    private fun nodeRow(rs: ResultSet) =
        NavigationNode(
            NavigationScreen(rs.getString("screen"), rs.getString("route"), json.readValue(rs.getString("skeleton"))),
            rs.getString("description"),
        )

    /**
     * A screen becomes a graph node when it is described (a run stood on it) or is the end of a
     * learned edge; screens merely seen in a decision are not stored, so the node cap holds the map.
     */
    private fun record(
        scope: NavigationScope,
        screen: NavigationScreen,
    ) {
        db.update(
            "INSERT INTO pmsautomation_navigation_nodes(scope_key,screen,route,skeleton) VALUES (?,?,?,?::jsonb) ON CONFLICT DO NOTHING",
            scope.key,
            screen.id,
            screen.route,
            json.writeValueAsString(screen.skeleton),
        )
    }

    private fun runRow(rs: ResultSet): NavigationRun =
        NavigationRun(
            rs.getString("id"),
            NavigationScope(
                NavigationActor(rs.getString("actor_type"), rs.getString("actor_id"), rs.getString("accommodation_id")),
                rs.getString("origin"),
            ),
            rs.getString("goal"),
            json.readValue<List<String>>(rs.getString("expect")),
            rs.getTimestamp("expires_at").toInstant(),
            rs.getString("outcome"),
            rs.getInt("recipe_version").takeUnless { rs.wasNull() },
        )

    override fun create(
        scope: NavigationScope,
        goal: String,
        expect: List<String>,
        requestId: String,
        expiresAt: Instant,
        recipe: Int?,
    ): NavigationRun =
        tx.execute {
            db.update(
                """INSERT INTO pmsautomation_navigation_runs(id, scope_key, accommodation_id, actor_type,
                actor_id, origin, goal, expect, request_id, expires_at, recipe_version)
            VALUES (?,?,?,?,?,?,?,?::jsonb,?,?,?) ON CONFLICT(accommodation_id, actor_type, actor_id, request_id) DO NOTHING""",
                id(),
                scope.key,
                scope.actor.accommodationId,
                scope.actor.type,
                scope.actor.id,
                scope.origin,
                goal,
                json.writeValueAsString(expect),
                requestId,
                Timestamp.from(expiresAt),
                recipe,
            )
            val run =
                db
                    .query(
                        "SELECT * FROM pmsautomation_navigation_runs WHERE accommodation_id=? AND actor_type=? AND actor_id=? AND request_id=?",
                        { rs, _ -> runRow(rs) },
                        scope.actor.accommodationId,
                        scope.actor.type,
                        scope.actor.id,
                        requestId,
                    ).single()
            if (run.goal != goal ||
                run.expect != expect ||
                run.scope.origin != scope.origin ||
                run.recipe != recipe
            ) {
                throw NavigationFailure("NAVIGATION_REQUEST_CONFLICT", NavigationFailureKind.CONFLICT)
            }
            run
        }!!

    override fun run(
        actor: NavigationActor,
        id: String,
    ): NavigationRun =
        db
            .query(
                "SELECT * FROM pmsautomation_navigation_runs WHERE id=? AND accommodation_id=? AND actor_type=? AND actor_id=?",
                { rs, _ -> runRow(rs) },
                id,
                actor.accommodationId,
                actor.type,
                actor.id,
            ).singleOrNull() ?: throw NavigationFailure("NAVIGATION_NOT_FOUND", NavigationFailureKind.NOT_FOUND)

    private fun lock(run: NavigationRun) {
        val active =
            db
                .query(
                    "SELECT outcome IS NULL AND expires_at > now() AS active FROM pmsautomation_navigation_runs WHERE id=? AND scope_key=? FOR UPDATE",
                    { rs, _ -> rs.getBoolean("active") },
                    run.id,
                    run.scope.key,
                ).singleOrNull()
        if (active != true) throw NavigationFailure("NAVIGATION_RUN_ENDED", NavigationFailureKind.CONFLICT)
    }

    override fun node(
        scope: NavigationScope,
        screen: String,
    ): NavigationNode? =
        db
            .query(
                "SELECT screen, route, skeleton, description FROM pmsautomation_navigation_nodes WHERE scope_key=? AND screen=?",
                { rs, _ -> nodeRow(rs) },
                scope.key,
                screen,
            ).singleOrNull()

    override fun graph(scope: NavigationScope): NavigationGraph {
        val nodes =
            db.query(
                "SELECT screen, route, skeleton, description FROM pmsautomation_navigation_nodes WHERE scope_key=? " +
                    "ORDER BY updated_at DESC, screen LIMIT 5001",
                { rs, _ -> nodeRow(rs) },
                scope.key,
            )
        val edges =
            db.query(
                "SELECT source, target, action_kind, frame_id, ref, locator FROM pmsautomation_navigation_edges WHERE scope_key=? " +
                    "ORDER BY updated_at DESC, source, target, locator_key LIMIT 10001",
                { rs, _ ->
                    NavigationEdge(
                        rs.getString("source"),
                        rs.getString("target"),
                        NavigationAction(
                            kind = rs.getString("action_kind"),
                            frameId = rs.getInt("frame_id"),
                            ref = rs.getString("ref"),
                            locator = rs.getString("locator"),
                        ),
                    )
                },
                scope.key,
            )
        if (nodes.size > 5000 || edges.size > 10000) throw NavigationFailure("NAVIGATION_GRAPH_LIMIT", NavigationFailureKind.CONFLICT)
        return NavigationGraph(nodes, edges)
    }

    override fun describe(
        run: NavigationRun,
        node: NavigationNode,
    ): NavigationNode =
        tx.execute {
            lock(run)
            db.update(
                """INSERT INTO pmsautomation_navigation_nodes(scope_key,screen,route,skeleton,description) VALUES (?,?,?,?::jsonb,?)
            ON CONFLICT(scope_key,screen) DO UPDATE SET description=EXCLUDED.description, updated_at=now()
            WHERE pmsautomation_navigation_nodes.description=''""",
                run.scope.key,
                node.screen.id,
                node.screen.route,
                json.writeValueAsString(node.screen.skeleton),
                node.description,
            )
            node(run.scope, node.screen.id)!!
        }!!

    private fun decisionRow(rs: ResultSet): StoredNavigationDecision =
        StoredNavigationDecision(
            rs.getString("id"),
            rs.getString("run_id"),
            rs.getString("request_id"),
            rs.getString("identity"),
            NavigationDecisionKind.valueOf(rs.getString("kind")),
            rs.getString("source"),
            rs.getString("target"),
            rs.getString("source_screen"),
            rs.getString("target_screen"),
            rs.getString("ref")?.let {
                NavigationAction(
                    kind = rs.getString("action_kind"),
                    frameId = rs.getInt("frame_id"),
                    ref = it,
                    locator = rs.getString("locator"),
                )
            },
            rs.getString("answer")?.let { NavigationAnswer(it, rs.getDouble("probability")) },
            rs.getString("guard_id"),
        )

    override fun claim(
        run: NavigationRun,
        question: NavigationQuestion,
        limit: Int,
        guardId: String?,
        charged: Boolean,
    ): NavigationClaim =
        tx.execute {
            lock(run)
            val existing =
                db
                    .query(
                        "SELECT * FROM pmsautomation_navigation_decisions WHERE run_id=? AND request_id=?",
                        { rs, _ -> decisionRow(rs) },
                        run.id,
                        question.requestId,
                    ).singleOrNull()
            if (existing != null) {
                if (existing.identity != question.identity || existing.guardId != guardId) {
                    throw NavigationFailure("NAVIGATION_REQUEST_CONFLICT", NavigationFailureKind.CONFLICT)
                }
                if (existing.answer == null) throw NavigationFailure("NAVIGATION_REQUEST_BUSY_OR_FAILED", NavigationFailureKind.CONFLICT)
                return@execute NavigationClaim(existing, false)
            }
            val spent = if (charged) 1 else 0
            if (db.update(
                    "UPDATE pmsautomation_navigation_runs SET model_calls=model_calls+? WHERE id=? AND model_calls<?",
                    spent,
                    run.id,
                    limit,
                ) !=
                1
            ) {
                throw NavigationFailure("NAVIGATION_MODEL_LIMIT", NavigationFailureKind.LIMIT)
            }
            val decision =
                StoredNavigationDecision(
                    id(),
                    run.id,
                    question.requestId,
                    question.identity,
                    question.kind,
                    question.source.state,
                    question.target?.state,
                    question.source.screen.id,
                    question.target?.screen?.id,
                    question.action,
                    null,
                    guardId,
                )
            db.update(
                """INSERT INTO pmsautomation_navigation_decisions(id,run_id,request_id,identity,kind,source,target,source_screen,target_screen,
                action_kind,frame_id,ref,locator,guard_id)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                decision.id,
                run.id,
                decision.requestId,
                decision.identity,
                decision.kind.name,
                decision.source,
                decision.target,
                decision.sourceScreen,
                decision.targetScreen,
                decision.action?.kind,
                decision.action?.frameId,
                decision.action?.ref,
                decision.action?.locator,
                decision.guardId,
            )
            NavigationClaim(decision, true)
        }!!

    override fun answer(
        run: NavigationRun,
        decisionId: String,
        answer: NavigationAnswer,
    ): StoredNavigationDecision =
        tx.execute {
            lock(run)
            if (db.update(
                    "UPDATE pmsautomation_navigation_decisions SET answer=?, probability=?, status='READY' " +
                        "WHERE id=? AND run_id=? AND status='PENDING'",
                    answer.answer,
                    answer.probability,
                    decisionId,
                    run.id,
                ) !=
                1
            ) {
                throw NavigationFailure("NAVIGATION_REQUEST_CONFLICT", NavigationFailureKind.CONFLICT)
            }
            db
                .query(
                    "SELECT * FROM pmsautomation_navigation_decisions WHERE id=? AND run_id=?",
                    { rs, _ -> decisionRow(rs) },
                    decisionId,
                    run.id,
                ).single()
        }!!

    override fun ticket(
        run: NavigationRun,
        decisionId: String,
        ticketHash: String,
        expiresAt: Instant,
    ) {
        tx.executeWithoutResult {
            lock(run)
            val updated =
                db.update(
                    "UPDATE pmsautomation_navigation_decisions SET ticket_hash=?, ticket_expires_at=? " +
                        "WHERE id=? AND run_id=? AND kind='GUARD' AND answer='YES' AND status='READY'",
                    ticketHash,
                    Timestamp.from(expiresAt),
                    decisionId,
                    run.id,
                )
            if (updated != 1) throw NavigationFailure("NAVIGATION_REQUEST_CONFLICT", NavigationFailureKind.CONFLICT)
        }
    }

    override fun approval(
        run: NavigationRun,
        ticketHash: String,
        source: String,
        action: NavigationAction,
        now: Instant,
    ): String? =
        db
            .query(
                "SELECT * FROM pmsautomation_navigation_decisions WHERE run_id=? AND ticket_hash=? AND ticket_expires_at > ? " +
                    "AND kind='GUARD' AND answer='YES' AND status='READY'",
                { rs, _ -> decisionRow(rs) },
                run.id,
                ticketHash,
                Timestamp.from(now),
            ).singleOrNull()
            ?.takeIf { it.source == source && it.action == action }
            ?.id

    override fun listRead(
        run: NavigationRun,
        screen: String,
    ): Boolean =
        db.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM pmsautomation_navigation_decisions WHERE run_id=? AND source_screen=? AND kind='GOAL' " +
                "AND answer='YES' AND status='READY') AND EXISTS(SELECT 1 FROM pmsautomation_navigation_decisions WHERE run_id=? " +
                "AND source_screen=? AND kind='FIELD' AND status='READY' AND answer NOT IN ('NONE','UNCERTAIN'))",
            Boolean::class.java,
            run.id,
            screen,
            run.id,
            screen,
        ) == true

    override fun purge(
        runsBefore: Instant,
        nodesBefore: Instant,
    ): Int {
        var deleted = 0
        do {
            // One page of old runs per transaction; decisions and transitions go with their run.
            val page =
                tx.execute {
                    val runs =
                        db.queryForList(
                            "SELECT id FROM pmsautomation_navigation_runs WHERE created_at < ? ORDER BY created_at LIMIT ? FOR UPDATE SKIP LOCKED",
                            String::class.java,
                            Timestamp.from(runsBefore),
                            PURGE_PAGE,
                        )
                    if (runs.isNotEmpty()) {
                        val ids = runs.toTypedArray()
                        deleted += db.update("DELETE FROM pmsautomation_navigation_transitions WHERE run_id = ANY(?)", ids)
                        deleted += db.update("DELETE FROM pmsautomation_navigation_decisions WHERE run_id = ANY(?)", ids)
                        deleted += db.update("DELETE FROM pmsautomation_navigation_runs WHERE id = ANY(?)", ids)
                    }
                    runs.size
                }!!
        } while (page == PURGE_PAGE)
        // A retired recipe is kept while runs refer to it; those runs are gone now.
        deleted +=
            db.update(
                """DELETE FROM pmsautomation_recipes r WHERE r.status='RETIRED' AND NOT EXISTS (
                SELECT 1 FROM pmsautomation_navigation_runs u WHERE u.scope_key=r.scope_key AND u.recipe_version=r.version)""",
            )
        // Screens no learned edge uses only cache a description; drop them once nobody wrote them for the retention time.
        deleted +=
            db.update(
                """DELETE FROM pmsautomation_navigation_nodes n WHERE n.updated_at < ? AND NOT EXISTS (
                SELECT 1 FROM pmsautomation_navigation_edges e WHERE e.scope_key=n.scope_key AND (e.source=n.screen OR e.target=n.screen))""",
                Timestamp.from(nodesBefore),
            )
        return deleted
    }

    override fun fail(
        run: NavigationRun,
        decisionId: String,
    ) {
        db.update(
            "UPDATE pmsautomation_navigation_decisions SET status='FAILED' WHERE id=? AND run_id=? AND status='PENDING'",
            decisionId,
            run.id,
        )
    }

    override fun learn(
        run: NavigationRun,
        requestId: String,
        edge: NavigationEdge,
        screens: List<NavigationScreen>,
        guardId: String,
        judgeId: String,
    ): NavigationEdge =
        tx.execute {
            lock(run)
            val decisions =
                db
                    .query(
                        "SELECT * FROM pmsautomation_navigation_decisions WHERE run_id=? AND id IN (?,?) AND status='READY'",
                        { rs, _ -> decisionRow(rs) },
                        run.id,
                        guardId,
                        judgeId,
                    ).associateBy {
                        it.id
                    }
            val guard = decisions[guardId]
            val judge = decisions[judgeId]
            // Edges join screens; the approvals must concern the same exact page that was guarded and judged.
            if (guard?.kind != NavigationDecisionKind.GUARD || guard.answer?.answer != "YES" || guard.sourceScreen != edge.source ||
                guard.action != edge.action ||
                judge?.kind != NavigationDecisionKind.JUDGE || judge.answer?.answer != "VALID" || judge.source != guard.source ||
                judge.sourceScreen != edge.source ||
                judge.targetScreen != edge.target ||
                judge.action != edge.action ||
                judge.guardId != guardId ||
                edge.action.locator == null
            ) {
                throw NavigationFailure("NAVIGATION_UNVERIFIED_TRANSITION", NavigationFailureKind.CONFLICT)
            }
            val identity = navigationHash(listOf(edge.source, edge.target, edge.action.toString(), guardId, judgeId).joinToString("\u0000"))
            val prior =
                db
                    .query(
                        "SELECT identity FROM pmsautomation_navigation_transitions WHERE run_id=? AND request_id=?",
                        { rs, _ -> rs.getString("identity") },
                        run.id,
                        requestId,
                    ).singleOrNull()
            if (prior != null) {
                if (prior != identity) throw NavigationFailure("NAVIGATION_REQUEST_CONFLICT", NavigationFailureKind.CONFLICT)
                return@execute edge
            }
            val used =
                db.queryForObject(
                    "SELECT count(*) FROM pmsautomation_navigation_transitions WHERE guard_id=? OR judge_id=?",
                    Long::class.java,
                    guardId,
                    judgeId,
                )
                    ?: 0
            if (used > 0) throw NavigationFailure("NAVIGATION_DECISION_CONSUMED", NavigationFailureKind.CONFLICT)
            db.update(
                """INSERT INTO pmsautomation_navigation_transitions(id,run_id,request_id,identity,source,target,action_kind,frame_id,ref,guard_id,judge_id,locator)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
                id(),
                run.id,
                requestId,
                identity,
                edge.source,
                edge.target,
                edge.action.kind,
                edge.action.frameId,
                edge.action.ref,
                guardId,
                judgeId,
                edge.action.locator,
            )
            screens.forEach { record(run.scope, it) }
            db.update(
                """INSERT INTO pmsautomation_navigation_edges(scope_key,source,target,locator_key,action_kind,frame_id,ref,locator)
            VALUES (?,?,?,?,?,?,?,?)
            ON CONFLICT(scope_key,source,target,locator_key) DO UPDATE SET frame_id=EXCLUDED.frame_id,ref=EXCLUDED.ref,updated_at=now()""",
                run.scope.key,
                edge.source,
                edge.target,
                navigationHash(listOf(edge.action.kind, edge.action.locator).joinToString("\u0000")),
                edge.action.kind,
                edge.action.frameId,
                edge.action.ref,
                edge.action.locator,
            )
            edge
        }!!

    override fun finish(
        run: NavigationRun,
        outcome: String,
        interruptions: List<NavigationInterruption>,
    ) {
        tx.executeWithoutResult {
            val prior =
                db
                    .query(
                        "SELECT outcome FROM pmsautomation_navigation_runs WHERE id=? AND scope_key=? FOR UPDATE",
                        { rs, _ -> rs.getString("outcome") },
                        run.id,
                        run.scope.key,
                    ).singleOrNull()
            if (prior != null && prior != outcome) throw NavigationFailure("NAVIGATION_REQUEST_CONFLICT", NavigationFailureKind.CONFLICT)
            if (outcome == "REACHED" &&
                (
                    db.queryForObject(
                        "SELECT count(*) FROM pmsautomation_navigation_decisions WHERE run_id=? AND kind='GOAL' AND answer='YES' AND status='READY'",
                        Long::class.java,
                        run.id,
                    )
                        ?: 0
                ) ==
                0L
            ) {
                throw NavigationFailure("NAVIGATION_GOAL_UNVERIFIED", NavigationFailureKind.CONFLICT)
            }
            db.update(
                "UPDATE pmsautomation_navigation_runs SET outcome=?, interruptions=COALESCE(?::jsonb, interruptions) WHERE id=? AND scope_key=?",
                outcome,
                interruptions.takeIf { it.isNotEmpty() }?.let(json::writeValueAsString),
                run.id,
                run.scope.key,
            )
        }
    }

    private fun recipeRow(rs: ResultSet) =
        NavigationRecipe(
            rs.getInt("version"),
            RecipeStatus.valueOf(rs.getString("status")),
            json.readValue<RecipeDocument>(rs.getString("body")).body(),
        )

    override fun recipes(scope: NavigationScope): List<NavigationRecipe> =
        db.query(
            "SELECT version, status, body FROM pmsautomation_recipes WHERE scope_key=? AND status IN ('DRAFT','ACTIVE') ORDER BY version",
            { rs, _ -> recipeRow(rs) },
            scope.key,
        )

    override fun recipe(
        scope: NavigationScope,
        version: Int,
    ): NavigationRecipe? =
        db
            .query(
                "SELECT version, status, body FROM pmsautomation_recipes WHERE scope_key=? AND version=?",
                { rs, _ -> recipeRow(rs) },
                scope.key,
                version,
            ).singleOrNull()

    override fun confirmed(accommodationId: String): Boolean =
        db.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM pmsautomation_recipes WHERE accommodation_id=? AND status='ACTIVE')",
            Boolean::class.java,
            accommodationId,
        ) == true

    /** Serializes recipe writes of one scope (version numbers, one draft, one active). */
    private fun lockRecipes(scope: NavigationScope) {
        db.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", { _, _ -> }, "pmsautomation_recipes:${scope.key}")
    }

    override fun draft(
        scope: NavigationScope,
        body: RecipeBody,
    ): NavigationRecipe =
        tx.execute {
            lockRecipes(scope)
            db.update("DELETE FROM pmsautomation_recipes WHERE scope_key=? AND status='DRAFT'", scope.key)
            val version =
                (db.queryForObject("SELECT max(version) FROM pmsautomation_recipes WHERE scope_key=?", Int::class.java, scope.key) ?: 0) + 1
            db.update(
                """INSERT INTO pmsautomation_recipes(scope_key, version, accommodation_id, origin, status, body, body_hash,
                learned_by_type, learned_by_id) VALUES (?,?,?,?,'DRAFT',?::jsonb,?,?,?)""",
                scope.key,
                version,
                scope.actor.accommodationId,
                scope.origin,
                json.writeValueAsString(RecipeDocument.of(body)),
                body.hash(),
                scope.actor.type,
                scope.actor.id,
            )
            NavigationRecipe(version, RecipeStatus.DRAFT, body)
        }!!

    override fun confirm(
        scope: NavigationScope,
        version: Int,
        hash: String,
    ): NavigationRecipe =
        tx.execute {
            lockRecipes(scope)
            val draft =
                db
                    .query(
                        "SELECT version, status, body FROM pmsautomation_recipes WHERE scope_key=? AND version=? AND status='DRAFT'",
                        { rs, _ -> recipeRow(rs) },
                        scope.key,
                        version,
                    ).singleOrNull() ?: throw NavigationFailure("NAVIGATION_RECIPE_NOT_FOUND", NavigationFailureKind.NOT_FOUND)
            if (draft.body.hash() != hash) throw NavigationFailure("NAVIGATION_RECIPE_CHANGED", NavigationFailureKind.CONFLICT)
            db.update("UPDATE pmsautomation_recipes SET status='RETIRED' WHERE scope_key=? AND status='ACTIVE'", scope.key)
            db.update(
                """UPDATE pmsautomation_recipes SET status='ACTIVE', confirmed_by_type=?, confirmed_by_id=?, confirmed_at=now()
                WHERE scope_key=? AND version=?""",
                scope.actor.type,
                scope.actor.id,
                scope.key,
                version,
            )
            draft.copy(status = RecipeStatus.ACTIVE)
        }!!
}
