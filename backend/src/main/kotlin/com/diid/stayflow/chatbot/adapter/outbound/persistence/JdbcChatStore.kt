package com.diid.stayflow.chatbot.adapter.outbound.persistence

import com.diid.stayflow.chatbot.application.port.outbound.ChatStore
import com.diid.stayflow.chatbot.application.port.outbound.ChatTokenLedger
import com.diid.stayflow.chatbot.application.result.ChatConversationResult
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.application.service.ChatLimits
import com.diid.stayflow.chatbot.domain.model.ChatCommit
import com.diid.stayflow.chatbot.domain.model.ChatOutcome
import com.diid.stayflow.chatbot.domain.model.ChatReference
import com.diid.stayflow.chatbot.domain.model.ChatScope
import com.diid.stayflow.chatbot.domain.model.ConversationSnapshot
import com.diid.stayflow.chatbot.domain.model.PrivateBinding
import com.diid.stayflow.chatbot.domain.model.RequestLease
import com.diid.stayflow.chatbot.domain.model.StoredMessage
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.support.TransactionTemplate
import java.security.MessageDigest
import java.sql.ResultSet
import java.util.UUID

class JdbcChatStore(
    private val db: JdbcTemplate,
    private val tx: TransactionTemplate,
    private val cipher: ChatCipher,
    private val monthlyTokens: Long,
) : ChatStore,
    ChatTokenLedger {
    private fun id() = UUID.randomUUID().toString()

    private fun aad(
        scope: ChatScope,
        field: String,
    ) = "${scope.accommodationId}/${scope.actorType}/${scope.actorId}/$field"

    private fun seal(
        scope: ChatScope,
        field: String,
        value: String,
    ) = cipher.seal(value, aad(scope, field))

    private fun open(
        scope: ChatScope,
        field: String,
        bytes: ByteArray,
    ) = cipher.open(bytes, aad(scope, field))

    private fun strings(
        rs: ResultSet,
        name: String,
    ): Set<String> = (rs.getArray(name).array as Array<*>).map { it.toString() }.toSet()

    private fun array(values: Set<String>): String =
        "{" +
            values.joinToString(",") { value ->
                require(value.matches(Regex("[a-z._]+")))
                value
            } + "}"

    private fun lock(key: String) {
        db.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", { _, _ -> true }, key)
    }

    private fun owner(
        scope: ChatScope,
        conversationId: String,
    ) {
        if (db.queryForObject(
                "SELECT count(*) FROM chatbot_conversations WHERE id=? AND accommodation_id=? AND owner_type=? AND owner_id=? AND deleted_at IS NULL",
                Long::class.java,
                conversationId,
                scope.accommodationId,
                scope.actorType,
                scope.actorId,
            ) !=
            1L
        ) {
            throw ChatFailure("CHAT_NOT_FOUND", 404)
        }
    }

    override fun claim(
        scope: ChatScope,
        clientRequestId: String,
        conversationId: String?,
        question: String,
    ): RequestLease =
        tx.execute {
            lock("chat-request/${scope.actorType}/${scope.actorId}")
            val hash = cipher.hmac(aad(scope, "$conversationId/$clientRequestId/$question"))
            val previous =
                db
                    .query(
                        "SELECT *,lease_until>now() AS lease_active FROM chatbot_requests " +
                            "WHERE accommodation_id=? AND actor_type=? AND actor_id=? AND client_request_id=?",
                        {
                            rs,
                            _,
                            ->
                            if (!MessageDigest.isEqual(hash, rs.getBytes("request_hmac"))) throw ChatFailure("CHAT_REQUEST_CONFLICT", 409)
                            if (rs.getString("state") == "FAILED") throw ChatFailure("CHAT_REQUEST_FAILED", 409)
                            if (rs.getString("state") != "COMPLETED") {
                                if (!rs.getBoolean("lease_active")) throw ChatFailure("CHAT_LEASE_EXPIRED", 409)
                                throw ChatFailure("CHAT_REQUEST_IN_PROGRESS", 409)
                            }
                            RequestLease(rs.getString("id"), rs.getString("lease_token"), rs.getString("response_message_id"))
                        },
                        scope.accommodationId,
                        scope.actorType,
                        scope.actorId,
                        clientRequestId,
                    ).firstOrNull()
            if (previous != null) return@execute previous
            if (conversationId != null) {
                owner(scope, conversationId)
                lock("chat-conversation/$conversationId")
                if (db.queryForObject(
                        "SELECT count(*) FROM chatbot_requests WHERE conversation_id=? AND state='PROCESSING' AND lease_until>now()",
                        Long::class.java,
                        conversationId,
                    )!! >
                    0
                ) {
                    throw ChatFailure("CHAT_CONVERSATION_BUSY", 409)
                }
            }
            // A short abuse limit is independent from monthly token quota; concurrent requests count too.
            if (db.queryForObject(
                    "SELECT count(*) FROM chatbot_requests WHERE actor_type=? AND actor_id=? AND created_at>now()-interval '1 minute'",
                    Long::class.java,
                    scope.actorType,
                    scope.actorId,
                )!! >=
                6
            ) {
                throw ChatFailure("CHAT_RATE_LIMIT", 429)
            }
            val lease = RequestLease(id(), id())
            db.update(
                "INSERT INTO chatbot_requests(id,accommodation_id,actor_type,actor_id,client_request_id,conversation_id,request_hmac,state,lease_token,lease_until) VALUES (?,?,?,?,?,?,?,'PROCESSING',?,now()+interval '10 minutes')",
                lease.id,
                scope.accommodationId,
                scope.actorType,
                scope.actorId,
                clientRequestId,
                conversationId,
                hash,
                lease.token,
            )
            lease
        }!!

    override fun load(
        scope: ChatScope,
        conversationId: String,
    ): ConversationSnapshot {
        owner(scope, conversationId)
        val messages =
            db.query(
                "SELECT * FROM chatbot_messages WHERE conversation_id=? AND accommodation_id=? ORDER BY seq",
                { rs, _ -> message(scope, rs) },
                conversationId,
                scope.accommodationId,
            )
        val bindings =
            db
                .query(
                    "SELECT * FROM chatbot_private_bindings " +
                        "WHERE conversation_id=? AND accommodation_id=? AND expires_at>now() AND masking_version=1",
                    {
                        rs,
                        _,
                        ->
                        val alias = rs.getString("alias")
                        PrivateBinding(
                            alias,
                            open(
                                scope,
                                "binding/$conversationId/$alias",
                                rs.getBytes("display_value_sealed"),
                            ),
                            rs.getString("permission_code"),
                            rs.getString("entity_type"),
                            rs.getBytes("entity_id_sealed")?.let {
                                open(scope, "binding-id/$conversationId/$alias", it)
                            },
                        )
                    },
                    conversationId,
                    scope.accommodationId,
                )
        return db
            .query("SELECT * FROM chatbot_conversations WHERE id=? AND accommodation_id=?", { rs, _ ->
                val compatible = rs.getInt("masking_version") == 1 && rs.getInt("summary_policy_version") == 1
                ConversationSnapshot(
                    conversationId,
                    rs.getLong(
                        "revision",
                    ),
                    rs.getLong("last_seq"),
                    if (compatible) {
                        rs
                            .getBytes("safe_summary_sealed")
                            ?.let {
                                open(scope, "summary/$conversationId", it)
                            }.orEmpty()
                    } else {
                        ""
                    },
                    if (compatible) {
                        rs.getLong(
                            "summary_through_seq",
                        )
                    } else {
                        0
                    },
                    strings(rs, "summary_permission_keys"),
                    messages,
                    bindings,
                )
            }, conversationId, scope.accommodationId)
            .single()
    }

    private fun message(
        scope: ChatScope,
        rs: ResultSet,
    ): StoredMessage {
        val id = rs.getString("id")
        return StoredMessage(
            id,
            rs.getLong("seq"),
            rs.getString("role"),
            open(scope, "content/$id", rs.getBytes("content_sealed")),
            open(scope, "safe/$id", rs.getBytes("safe_content_sealed")),
            ChatOutcome.valueOf(rs.getString("outcome")),
            strings(rs, "context_permission_keys"),
            rs.getBoolean("context_eligible") && rs.getInt("masking_version") == 1,
            rs.getTimestamp("created_at").toInstant(),
        )
    }

    override fun list(scope: ChatScope) =
        db
            .query(
                "SELECT id,title_sealed,updated_at,pinned_at FROM chatbot_conversations " +
                    "WHERE accommodation_id=? AND owner_type=? AND owner_id=? AND deleted_at IS NULL " +
                    // Pinned conversations are never pushed out of the page by newer ones.
                    "ORDER BY pinned_at DESC NULLS LAST,updated_at DESC LIMIT 100",
                {
                    rs,
                    _,
                    ->
                    ChatConversationResult(
                        rs
                            .getString(
                                "id",
                            ),
                        rs
                            .getBytes("title_sealed")
                            ?.let {
                                open(scope, "title/${rs.getString("id")}", it)
                            }.orEmpty(),
                        rs.getTimestamp("updated_at").toInstant(),
                        rs.getTimestamp("pinned_at")?.toInstant(),
                    )
                },
                scope.accommodationId,
                scope.actorType,
                scope.actorId,
            )

    private fun reference(
        scope: ChatScope,
        rs: ResultSet,
    ): ChatReference {
        val id = rs.getString("action_id")
        return ChatReference(
            id,
            rs.getString("source_key"),
            open(scope, "label/$id", rs.getBytes("label_sealed")),
            rs.getString("target_type"),
            open(scope, "target/$id", rs.getBytes("target_id_sealed")),
            rs.getString("permission_code"),
            rs.getTimestamp("as_of").toInstant(),
        )
    }

    override fun references(
        scope: ChatScope,
        messageId: String,
    ): List<ChatReference> =
        db.query(
            "SELECT r.* FROM chatbot_references r JOIN chatbot_messages m ON m.id=r.message_id JOIN chatbot_conversations c ON c.id=m.conversation_id WHERE r.message_id=? AND c.accommodation_id=? AND c.owner_type=? AND c.owner_id=? AND c.deleted_at IS NULL AND r.expires_at>now() ORDER BY r.source_key",
            { rs, _ -> reference(scope, rs) },
            messageId,
            scope.accommodationId,
            scope.actorType,
            scope.actorId,
        )

    override fun action(
        scope: ChatScope,
        actionId: String,
    ): ChatReference =
        db
            .query(
                "SELECT r.* FROM chatbot_references r JOIN chatbot_messages m ON m.id=r.message_id JOIN chatbot_conversations c ON c.id=m.conversation_id WHERE r.action_id=? AND c.accommodation_id=? AND c.owner_type=? AND c.owner_id=? AND c.deleted_at IS NULL AND r.expires_at>now()",
                { rs, _ -> reference(scope, rs) },
                actionId,
                scope.accommodationId,
                scope.actorType,
                scope.actorId,
            ).firstOrNull()
            ?: throw ChatFailure("CHAT_NOT_FOUND", 404)

    override fun replay(
        scope: ChatScope,
        messageId: String,
    ): Pair<ConversationSnapshot, StoredMessage> {
        val conversationId =
            db
                .query(
                    "SELECT m.conversation_id FROM chatbot_messages m JOIN chatbot_conversations c ON c.id=m.conversation_id WHERE m.id=? AND c.accommodation_id=? AND c.owner_type=? AND c.owner_id=? AND c.deleted_at IS NULL",
                    { rs, _ -> rs.getString(1) },
                    messageId,
                    scope.accommodationId,
                    scope.actorType,
                    scope.actorId,
                ).firstOrNull()
                ?: throw ChatFailure("CHAT_NOT_FOUND", 404)
        val conversation = load(scope, conversationId)
        return conversation to conversation.messages.single { it.id == messageId }
    }

    private fun requireLease(
        scope: ChatScope,
        lease: RequestLease,
    ) {
        val cancelled =
            db
                .query(
                    "SELECT cancel_requested_at IS NOT NULL FROM chatbot_requests WHERE id=? AND accommodation_id=? AND actor_type=? AND actor_id=? AND lease_token=? AND state='PROCESSING' AND lease_until>now() FOR UPDATE",
                    { rs, _ -> rs.getBoolean(1) },
                    lease.id,
                    scope.accommodationId,
                    scope.actorType,
                    scope.actorId,
                    lease.token,
                ).firstOrNull() ?: throw ChatFailure("CHAT_LEASE_EXPIRED", 409)
        // Every model call and the final save pass here, so a stop is honoured before anything more is charged or kept.
        if (cancelled) throw ChatFailure("CHAT_CANCELLED", 409)
    }

    override fun commit(commit: ChatCommit): StoredMessage =
        tx.execute {
            val s = commit.scope
            val c = commit.conversation
            lock("chat-conversation/${c.id}")
            requireLease(s, commit.lease)
            if (c.revision == 0L &&
                c.lastSeq == 0L
            ) {
                db.update(
                    "INSERT INTO chatbot_conversations(id,accommodation_id,owner_type,owner_id,title_sealed) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING",
                    c.id,
                    s.accommodationId,
                    s.actorType,
                    s.actorId,
                    seal(s, "title/${c.id}", commit.question.take(ChatLimits.TITLE_MAX_CHARS)),
                )
            }
            owner(s, c.id)
            if (db.update(
                    "UPDATE chatbot_conversations SET revision=revision+1,last_seq=?,safe_summary_sealed=?,summary_through_seq=?,summary_permission_keys=?::text[],updated_at=now() WHERE id=? AND accommodation_id=? AND revision=? AND deleted_at IS NULL",
                    c.lastSeq + 2,
                    seal(s, "summary/${c.id}", commit.summary),
                    commit.summaryThroughSeq,
                    array(commit.summaryPermissions),
                    c.id,
                    s.accommodationId,
                    c.revision,
                ) !=
                1
            ) {
                throw ChatFailure("CHAT_CONVERSATION_CHANGED", 409)
            }
            // Same database transaction timestamp as messages.created_at and request.completed_at.
            val createdAt = db.queryForObject("SELECT CURRENT_TIMESTAMP", java.sql.Timestamp::class.java)!!.toInstant()
            val user =
                StoredMessage(
                    id(),
                    c.lastSeq + 1,
                    "USER",
                    commit.question,
                    commit.safeQuestion,
                    commit.outcome,
                    emptySet(),
                    commit.outcome == ChatOutcome.SUCCESS,
                    createdAt,
                )
            val assistant =
                StoredMessage(
                    id(),
                    c.lastSeq + 2,
                    "ASSISTANT",
                    commit.answer,
                    commit.answer,
                    commit.outcome,
                    commit.permissions,
                    commit.outcome == ChatOutcome.SUCCESS,
                    createdAt,
                )
            for (m in listOf(
                user,
                assistant,
            )) {
                db.update(
                    "INSERT INTO chatbot_messages(id,accommodation_id,conversation_id,request_id,seq,role,outcome,content_sealed,safe_content_sealed,context_eligible,context_permission_keys) VALUES (?,?,?,?,?,?,?,?,?,?,?::text[])",
                    m.id,
                    s.accommodationId,
                    c.id,
                    commit.lease.id,
                    m.seq,
                    m.role,
                    m.outcome.name,
                    seal(s, "content/${m.id}", m.content),
                    seal(s, "safe/${m.id}", m.safeContent),
                    m.contextEligible,
                    array(m.permissions),
                )
            }
            commit.bindings.distinctBy { it.alias }.forEach { b ->
                db
                    .update(
                        "INSERT INTO chatbot_private_bindings(id,accommodation_id,conversation_id,alias,entity_type,entity_id_sealed,display_value_sealed,permission_code) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(conversation_id,alias) DO NOTHING",
                        id(),
                        s.accommodationId,
                        c.id,
                        b.alias,
                        b.entityType,
                        b.entityId
                            ?.let {
                                seal(s, "binding-id/${c.id}/${b.alias}", it)
                            },
                        seal(s, "binding/${c.id}/${b.alias}", b.value),
                        b.permission,
                    )
            }
            commit.references.forEach { r ->
                db.update(
                    "INSERT INTO chatbot_references(action_id,accommodation_id,message_id,source_key,target_type,target_id_sealed,label_sealed,permission_code,as_of) VALUES (?,?,?,?,?,?,?,?,?)",
                    r.actionId,
                    s.accommodationId,
                    assistant.id,
                    r.sourceKey,
                    r.targetType,
                    seal(s, "target/${r.actionId}", r.targetId),
                    seal(s, "label/${r.actionId}", r.label),
                    r.permission,
                    java.sql.Timestamp.from(r.asOf),
                )
            }
            db.update(
                "UPDATE chatbot_requests SET state='COMPLETED',conversation_id=?,response_message_id=?,completed_at=now() WHERE id=? AND lease_token=?",
                c.id,
                assistant.id,
                commit.lease.id,
                commit.lease.token,
            )
            assistant
        }!!

    override fun fail(
        scope: ChatScope,
        lease: RequestLease,
    ) {
        db.update(
            "UPDATE chatbot_requests SET state='FAILED',completed_at=now() WHERE id=? AND lease_token=? AND accommodation_id=? AND state='PROCESSING'",
            lease.id,
            lease.token,
            scope.accommodationId,
        )
    }

    override fun cancel(
        scope: ChatScope,
        clientRequestId: String,
    ): Boolean =
        db.update(
            "UPDATE chatbot_requests SET cancel_requested_at=coalesce(cancel_requested_at,now()) " +
                "WHERE accommodation_id=? AND actor_type=? AND actor_id=? AND client_request_id=? AND state='PROCESSING'",
            scope.accommodationId,
            scope.actorType,
            scope.actorId,
            clientRequestId,
        ) == 1

    override fun update(
        scope: ChatScope,
        conversationId: String,
        title: String?,
        pinned: Boolean?,
    ) {
        tx.execute {
            lock("chat-conversation/$conversationId")
            owner(scope, conversationId)
            if (title != null) {
                db.update(
                    "UPDATE chatbot_conversations SET title_sealed=? WHERE id=?",
                    seal(scope, "title/$conversationId", title),
                    conversationId,
                )
            }
            // Pinning again keeps the first pin time, so a pinned conversation does not jump to the top.
            if (pinned == true) db.update("UPDATE chatbot_conversations SET pinned_at=coalesce(pinned_at,now()) WHERE id=?", conversationId)
            if (pinned == false) db.update("UPDATE chatbot_conversations SET pinned_at=NULL WHERE id=?", conversationId)
        }
    }

    override fun delete(
        scope: ChatScope,
        conversationId: String,
    ) {
        tx.execute {
            lock("chat-conversation/$conversationId")
            owner(scope, conversationId)
            db.update(
                "UPDATE chatbot_conversations SET deleted_at=now(),title_sealed=NULL,safe_summary_sealed=NULL,revision=revision+1 WHERE id=?",
                conversationId,
            )
            db.update("DELETE FROM chatbot_private_bindings WHERE conversation_id=?", conversationId)
            db.update(
                "DELETE FROM chatbot_references WHERE message_id IN (SELECT id FROM chatbot_messages WHERE conversation_id=?)",
                conversationId,
            )
            // Retain message ids for idempotency/audit, erase private text on delete.
            db
                .query("SELECT id FROM chatbot_messages WHERE conversation_id=?", { rs, _ -> rs.getString(1) }, conversationId)
                .forEach { id ->
                    db.update(
                        "UPDATE chatbot_messages SET content_sealed=?,safe_content_sealed=?,context_eligible=false WHERE id=?",
                        seal(scope, "content/$id", ""),
                        seal(scope, "safe/$id", ""),
                        id,
                    )
                }
        }
    }

    private fun used(scope: ChatScope): Long =
        db.queryForObject(
            "SELECT COALESCE(SUM(CASE WHEN state='RECORDED' THEN input_tokens+output_tokens WHEN state='RELEASED' THEN 0 ELSE reserved_tokens END),0) FROM chatbot_token_calls WHERE actor_type=? AND actor_id=? AND created_at >= date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'",
            Long::class.java,
            scope.actorType,
            scope.actorId,
        )!!

    override fun reserve(
        scope: ChatScope,
        lease: RequestLease,
        phase: String,
        provider: String,
        model: String,
        tokens: Long,
    ): String =
        tx.execute {
            lock("chat-quota/${scope.actorType}/${scope.actorId}")
            requireLease(scope, lease)
            if (tokens <= 0 || used(scope) > monthlyTokens - tokens) throw ChatFailure("CHAT_QUOTA_EXCEEDED", 429)
            val id = id()
            db.update(
                "INSERT INTO chatbot_token_calls(id,accommodation_id,actor_type,actor_id,request_id,phase,provider,model,reserved_tokens,state) VALUES (?,?,?,?,?,?,?,?,?,'RESERVED')",
                id,
                scope.accommodationId,
                scope.actorType,
                scope.actorId,
                lease.id,
                phase,
                provider,
                model,
                tokens,
            )
            id
        }!!

    override fun settle(
        callId: String,
        input: Long?,
        output: Long?,
    ) {
        if (input != null && output != null && input >= 0 &&
            output >= 0
        ) {
            db.update(
                "UPDATE chatbot_token_calls SET input_tokens=?,output_tokens=?,state='RECORDED',finalized_at=now() WHERE id=? AND state IN ('RESERVED','RECONCILE')",
                input,
                output,
                callId,
            )
        } else {
            db.update("UPDATE chatbot_token_calls SET state='RECONCILE',finalized_at=now() WHERE id=? AND state='RESERVED'", callId)
        }
    }

    override fun usagePercent(scope: ChatScope): Int {
        val recorded =
            db.queryForObject(
                "SELECT COALESCE(SUM(input_tokens+output_tokens),0) FROM chatbot_token_calls WHERE actor_type=? AND actor_id=? AND state='RECORDED' AND created_at >= date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'",
                Long::class.java,
                scope.actorType,
                scope.actorId,
            )!!
        return ((recorded.toDouble() / monthlyTokens) * 100).toInt().coerceIn(0, 100)
    }

    override fun usagePending(scope: ChatScope): Boolean =
        db.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM chatbot_token_calls WHERE actor_type=? AND actor_id=? AND state IN ('RESERVED','RECONCILE') AND created_at >= date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')",
            Boolean::class.java,
            scope.actorType,
            scope.actorId,
        )!!
}
