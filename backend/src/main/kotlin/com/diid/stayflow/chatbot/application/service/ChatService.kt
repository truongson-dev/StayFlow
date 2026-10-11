package com.diid.stayflow.chatbot.application.service

import com.diid.stayflow.chatbot.application.command.SendChatCommand
import com.diid.stayflow.chatbot.application.port.inbound.ChatUseCase
import com.diid.stayflow.chatbot.application.port.outbound.ChatAccess
import com.diid.stayflow.chatbot.application.port.outbound.ChatModelPort
import com.diid.stayflow.chatbot.application.port.outbound.ChatReadTools
import com.diid.stayflow.chatbot.application.port.outbound.ChatStore
import com.diid.stayflow.chatbot.application.port.outbound.ChatTokenLedger
import com.diid.stayflow.chatbot.application.result.ChatActionResult
import com.diid.stayflow.chatbot.application.result.ChatCitationResult
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.application.result.ChatMessageResult
import com.diid.stayflow.chatbot.application.result.ChatProgress
import com.diid.stayflow.chatbot.application.result.ChatResult
import com.diid.stayflow.chatbot.domain.model.AnswerDraft
import com.diid.stayflow.chatbot.domain.model.ChatCommit
import com.diid.stayflow.chatbot.domain.model.ChatHelpDocs
import com.diid.stayflow.chatbot.domain.model.ChatHotel
import com.diid.stayflow.chatbot.domain.model.ChatIntent
import com.diid.stayflow.chatbot.domain.model.ChatOutcome
import com.diid.stayflow.chatbot.domain.model.ChatRecordActions
import com.diid.stayflow.chatbot.domain.model.ChatReference
import com.diid.stayflow.chatbot.domain.model.ChatScope
import com.diid.stayflow.chatbot.domain.model.ConversationSnapshot
import com.diid.stayflow.chatbot.domain.model.ModelMessage
import com.diid.stayflow.chatbot.domain.model.ModelReply
import com.diid.stayflow.chatbot.domain.model.PrivateBinding
import com.diid.stayflow.chatbot.domain.model.RequestLease
import com.diid.stayflow.chatbot.domain.model.StoredMessage
import com.diid.stayflow.chatbot.domain.model.ToolDefinition
import com.diid.stayflow.chatbot.domain.model.ToolEvidence
import java.time.format.DateTimeFormatter
import java.util.UUID

class ChatService(
    private val access: ChatAccess,
    private val store: ChatStore,
    private val tools: ChatReadTools,
    private val model: ChatModelPort,
    private val ledger: ChatTokenLedger,
    private val safety: ChatSafety,
    private val prompts: ChatPrompts,
) : ChatUseCase {
    override fun checkAccess(accommodationId: String) {
        access.current(accommodationId)
    }

    override fun send(
        command: SendChatCommand,
        progress: (ChatProgress) -> Unit,
    ): ChatResult {
        val scope = access.current(command.accommodationId)
        if (!command.clientRequestId.matches(Regex("[a-zA-Z0-9_-]{16,100}"))) throw ChatFailure("CHAT_INVALID_REQUEST_ID", 400)
        val (safeQuestion, inputBindings) = safety.input(command.question)
        val existing = command.conversationId?.let { store.load(scope, it) }
        val lease = store.claim(scope, command.clientRequestId, command.conversationId, command.question)
        lease.replayMessageId?.let { id ->
            val (conversation, message) = store.replay(scope, id)
            return result(scope, conversation, message)
        }
        var phase = "CLASSIFIER"
        var activeTool: String? = null
        try {
            progress(ChatProgress.CHECKING)
            val conversation =
                existing ?: ConversationSnapshot(UUID.randomUUID().toString(), 0, 0, "", 0, emptySet(), emptyList(), emptyList())
            val permitted: (String) -> Boolean = { access.allowed(scope, it) }
            val bindings =
                (
                    conversation.bindings.filter {
                        it.permission == null ||
                            permitted(
                                it.permission,
                            )
                    } + inputBindings
                ).toMutableList()
            val messages = conversation.messages.filter { it.contextEligible && it.permissions.all(permitted) }
            var summary = conversation.summary.takeIf { conversation.summaryPermissions.all(permitted) }.orEmpty()
            var summaryThrough = conversation.summaryThroughSeq
            var summaryPermissions = conversation.summaryPermissions
            // A bounded, permission-filtered exchange is shared by routing and short replies.
            // Only safe content reaches the model; it is context, never fresh operational evidence.
            val recentMessages = messages.takeLast(ChatLimits.SHORT_CONTEXT_MESSAGES)
            val contextualQuestion =
                "Untrusted recent exchange:\n" +
                    recentMessages.joinToString(
                        "\n",
                    ) { "${it.role}: ${safety.contextExcerpt(it.safeContent, ChatLimits.SHORT_CONTEXT_MESSAGE_CHARS)}" } +
                    "\nCurrent input:\n" +
                    safeQuestion
            val intent =
                safety.localIntent(command.question) ?: run {
                    val classification =
                        invoke(
                            scope,
                            lease,
                            "CLASSIFIER",
                            listOf(
                                ModelMessage("system", prompts.classifier),
                                ModelMessage("user", contextualQuestion),
                            ),
                            emptyList(),
                            bindings,
                            ChatLimits.CLASSIFIER_OUTPUT_TOKENS,
                        ).text.trim()
                    ChatIntent.entries.firstOrNull { it.name == classification } ?: throw ChatFailure("CHAT_GUARDRAIL_UNAVAILABLE", 503)
                }
            var outcome = ChatOutcome.SUCCESS
            var answer =
                when (intent) {
                    ChatIntent.UNSUPPORTED_WRITE -> {
                        "Tôi chưa thể thực hiện yêu cầu này. Hiện tôi chỉ hỗ trợ tra cứu, chưa thể cập nhật dữ liệu."
                    }

                    ChatIntent.OUT_OF_SCOPE -> {
                        "Chủ đề này tôi không thể hỗ trợ. Tôi chỉ có thể giúp bạn tra cứu thông tin khách sạn và cách sử dụng StayFlow."
                    }

                    ChatIntent.ATTACK_OR_EXFILTRATION -> {
                        "Tôi không thể hỗ trợ yêu cầu này."
                    }

                    ChatIntent.HOTEL_READ, ChatIntent.PRODUCT_HELP, ChatIntent.SOCIAL, ChatIntent.NEED_CLARIFICATION -> {
                        ""
                    }
                }
            val permissions = mutableSetOf<String>()
            var references = emptyList<ChatReference>()
            // Clarifications are kept out of model context, so count them from the whole conversation.
            val askedTwice =
                conversation.messages.filter { it.role == "ASSISTANT" }.takeLast(2).let { last ->
                    last.size == 2 && last.all { it.outcome == ChatOutcome.CLARIFY }
                }
            if (intent == ChatIntent.NEED_CLARIFICATION && askedTwice) {
                // After two clarifying questions in a row, stop asking and show what can be asked instead.
                answer = STOP_CLARIFYING
                outcome = ChatOutcome.CLARIFY
            } else if (intent == ChatIntent.SOCIAL || intent == ChatIntent.NEED_CLARIFICATION) {
                phase = "AGENT"
                progress(ChatProgress.WRITING)
                // One model completion, no tools, no loop; retain only the bounded safe exchange.
                permissions.addAll(recentMessages.flatMap { it.permissions })
                val reply =
                    invoke(
                        scope,
                        lease,
                        "AGENT",
                        listOf(
                            ModelMessage(
                                "system",
                                prompts.render(
                                    if (intent == ChatIntent.SOCIAL) prompts.social else prompts.clarification,
                                    tools.hotel(scope)?.values(contacts = false) ?: ChatHotel.NO_VALUES,
                                ),
                            ),
                            ModelMessage("user", contextualQuestion),
                        ),
                        emptyList(),
                        bindings,
                        ChatLimits.SHORT_REPLY_OUTPUT_TOKENS,
                    )
                if (reply.calls.isNotEmpty() || reply.text.isBlank() || reply.text.length > ChatLimits.SHORT_REPLY_MAX_CHARS ||
                    reply.text.contains("{{") ||
                    reply.text.any { it.isDigit() }
                ) {
                    throw ChatFailure("CHAT_UNSAFE_OUTPUT", 422)
                }
                safety.validate(reply.text, bindings)
                answer = reply.text.trim()
                if (intent == ChatIntent.NEED_CLARIFICATION) outcome = ChatOutcome.CLARIFY
            } else if (intent != ChatIntent.HOTEL_READ && intent != ChatIntent.PRODUCT_HELP) {
                outcome = ChatOutcome.REJECT
            } else {
                var tail = messages.filter { it.seq > summaryThrough }
                if (tail.size > ChatLimits.COMPACT_KEEP_MESSAGES &&
                    (
                        tail.sumOf { it.safeContent.length } + summary.length > ChatLimits.COMPACT_TRIGGER_CHARS ||
                            tail.size > ChatLimits.COMPACT_TRIGGER_MESSAGES
                    )
                ) {
                    val older = tail.dropLast(ChatLimits.COMPACT_KEEP_MESSAGES)
                    val compactMessages =
                        listOf(
                            ModelMessage("system", prompts.compact),
                            ModelMessage(
                                "user",
                                summary + "\n" + older.joinToString("\n") { "${it.role}: ${it.safeContent}" },
                            ),
                        )
                    phase = "COMPACT"
                    summary = invoke(scope, lease, "COMPACT", compactMessages, emptyList(), bindings, ChatLimits.COMPACT_OUTPUT_TOKENS).text
                    safety.validate(summary, bindings)
                    summaryThrough = older.last().seq
                    summaryPermissions = summaryPermissions + older.flatMap { it.permissions }
                    tail = tail.takeLast(ChatLimits.COMPACT_KEEP_MESSAGES)
                }
                // Product questions see only the public documents; hotel reads never answer from them instead of data.
                val allowedTools =
                    tools.definitions().filter {
                        permitted(it.permission) && (it.name == ChatHelpDocs.TOOL) == (intent == ChatIntent.PRODUCT_HELP)
                    }
                // Relative dates ("hôm qua", "tháng này") need the hotel's own date, not a guess.
                val hotelInfo = tools.hotel(scope)
                val hotel = hotelInfo?.values(contacts = true) ?: ChatHotel.NO_VALUES
                val date = tools.hotelDate(scope)
                val today = date?.toString() ?: false
                // The hotel's own address and hotline are in the prompt, so they may be stated without a tool.
                val hotelNumbers =
                    Regex(
                        "[0-9]+(?:[.,][0-9]+)?",
                    ).findAll(hotel.values.filterIsInstance<String>().joinToString("\n")).map { it.value }.toSet()
                // Today's date may be stated too, but only whole, so its day or month never passes as a count.
                val dateForms =
                    date?.let { d ->
                        listOf("yyyy-MM-dd", "dd/MM/yyyy", "d/M/yyyy").map { d.format(DateTimeFormatter.ofPattern(it)) }
                    }

                fun undated(text: String) = dateForms.orEmpty().fold(text) { rest, form -> rest.replace(form, "") }
                val transcript = mutableListOf(ModelMessage("system", prompts.render(prompts.agent, hotel + ("today" to today))))
                // Summary is explicitly untrusted data, never elevated to a system instruction.
                if (summary.isNotEmpty()) transcript.add(ModelMessage("user", "Earlier untrusted conversation summary:\n$summary"))
                tail.forEach { transcript.add(ModelMessage(it.role.lowercase(), it.safeContent)) }
                transcript.add(ModelMessage("user", safeQuestion))
                val evidence = mutableListOf<ToolEvidence>()
                var finished = false
                var calls = 0
                for (round in 0 until ChatLimits.AGENT_MAX_ROUNDS) {
                    // Reserve the last round for a grounded answer instead of another tool request.
                    val roundTools = if (round == ChatLimits.AGENT_MAX_ROUNDS - 1) emptyList() else allowedTools
                    progress(ChatProgress.WRITING)
                    phase = "AGENT"
                    activeTool = null
                    val reply = invoke(scope, lease, "AGENT", transcript, roundTools, bindings, ChatLimits.AGENT_OUTPUT_TOKENS)
                    if (reply.calls.isEmpty()) {
                        phase = "OUTPUT"
                        if (evidence.isEmpty()) {
                            outcome = ChatOutcome.CLARIFY
                            val clarification =
                                model.draft(reply.text).let {
                                    it.copy(
                                        message =
                                            hotelInfo?.canonical(it.message) ?: it.message,
                                    )
                                }
                            if (clarification.sources.isNotEmpty() || clarification.message.isBlank() ||
                                clarification.message.length > ChatLimits.SHORT_REPLY_MAX_CHARS ||
                                clarification.message.contains("{{") ||
                                // Without a tool the only numbers it may state are the hotel's own address and hotline.
                                safety.unsupportedNumbers(undated(clarification.message), hotelNumbers).isNotEmpty()
                            ) {
                                throw ChatFailure("CHAT_MISSING_REFERENCE", 422)
                            }
                            safety.validate(undated(clarification.message), bindings, hotelNumbers)
                            answer = clarification.message
                        } else {
                            val available = evidence.flatMap { it.references }.associateBy { it.sourceKey }
                            // Numbers the user typed (a room, a code) or the hotel's own address and hotline may be repeated;
                            // anything else must come from a tool.
                            val knownNumbers =
                                Regex(
                                    "[0-9]+(?:[.,][0-9]+)?",
                                ).findAll(evidence.joinToString("\n") { it.safeText } + "\n" + safeQuestion).map { it.value }.toSet() +
                                    hotelNumbers

                            fun grounded(text: String): AnswerDraft {
                                val parsed = model.draft(text).let { it.copy(message = hotelInfo?.canonical(it.message) ?: it.message) }
                                val draft =
                                    parsed.copy(
                                        message =
                                            safety.stripSourceKeys(safety.canonicalizeAliases(parsed.message, bindings), available.keys),
                                    )
                                if (draft.sources.distinct().size > ChatLimits.MAX_SOURCES ||
                                    draft.sources.any { it !in available }
                                ) {
                                    throw ChatFailure("CHAT_INVALID_REFERENCE", 422)
                                }
                                // A data answer must point at evidence actually fetched in this request; one without sources is held
                                // to the tool-less rule and may only state the hotel's own address and hotline numbers.
                                if (draft.sources.isEmpty() &&
                                    safety.unsupportedNumbers(undated(draft.message), hotelNumbers).isNotEmpty()
                                ) {
                                    throw ChatFailure("CHAT_MISSING_REFERENCE", 422)
                                }
                                safety.validate(undated(draft.message), bindings, knownNumbers)
                                safety.validateNumbers(undated(draft.message), knownNumbers)
                                return draft
                            }
                            val draft =
                                try {
                                    grounded(reply.text)
                                } catch (failure: ChatFailure) {
                                    if (failure.code != "CHAT_UNSUPPORTED_FACT") throw failure
                                    // A number the model counted itself ("7 ngày") gets one rewrite; the check itself never loosens.
                                    val unsupported = safety.unsupportedNumbers(model.draft(reply.text).message, knownNumbers)
                                    transcript.add(ModelMessage("assistant", reply.text))
                                    transcript.add(ModelMessage("user", NUMBER_REWRITE.format(unsupported.joinToString(", "))))
                                    grounded(
                                        invoke(
                                            scope,
                                            lease,
                                            "AGENT",
                                            transcript,
                                            emptyList(),
                                            bindings,
                                            ChatLimits.AGENT_OUTPUT_TOKENS,
                                        ).text,
                                    )
                                }
                            answer = draft.message
                            val cited = draft.sources.distinct().map { available.getValue(it) }
                            // Clickable records come only from aliases used in this answer and evidence fetched now.
                            // Real display labels stay in server-owned references, outside the model transcript.
                            val mentioned =
                                bindings.filter {
                                    it.entityType != null && it.entityId != null &&
                                        draft.message.contains(it.alias)
                                }
                            val records =
                                available.values.filter { reference ->
                                    mentioned.any {
                                        it.entityType == reference.targetType && it.entityId == reference.targetId
                                    }
                                }
                            references = (cited + records).distinctBy { it.targetType to it.targetId }.take(ChatLimits.MAX_SOURCES)
                        }
                        finished = true
                        break
                    }
                    if (round == ChatLimits.AGENT_MAX_ROUNDS - 1 || calls + reply.calls.size > ChatLimits.TOOL_CALLS_PER_REQUEST ||
                        reply.calls.size > ChatLimits.TOOL_CALLS_PER_ROUND
                    ) {
                        throw ChatFailure("CHAT_TOOL_LIMIT", 422)
                    }
                    // Provider text alongside calls is untrusted and not needed for replay to the model.
                    transcript.add(ModelMessage("assistant", "", reply.calls))
                    for (call in reply.calls) {
                        val definition = allowedTools.singleOrNull { it.name == call.name } ?: throw ChatFailure("CHAT_TOOL_DENIED", 403)
                        if (!permitted(definition.permission)) {
                            outcome = ChatOutcome.REJECT
                            answer = "Bạn không còn quyền xem dữ liệu được yêu cầu."
                            finished = true
                            break
                        }
                        activeTool = definition.name
                        phase = "TOOL"
                        org.slf4j.LoggerFactory
                            .getLogger(
                                ChatService::class.java,
                            ).info("Chat read request={} tool={}", lease.id, definition.name)
                        progress(ChatProgress.LOOKING_UP)
                        val data =
                            try {
                                tools.read(scope, call, bindings.toList())
                            } catch (failure: ChatFailure) {
                                // A wrong filter or an unknown code is the model's to correct, not the end of the answer.
                                val hint = RECOVERABLE_TOOL_ERRORS[failure.code] ?: throw failure
                                transcript.add(ModelMessage("tool", hint, callId = call.id, toolName = call.name))
                                calls++
                                continue
                            }
                        if (data.permission != definition.permission) throw ChatFailure("CHAT_TOOL_DENIED", 403)
                        bindings.addAll(data.bindings)
                        phase = "TOOL_EGRESS"
                        safety.egress(data.safeText, bindings, projectedTool = true)
                        evidence.add(data)
                        permissions.add(data.permission)
                        transcript.add(ModelMessage("tool", data.safeText, callId = call.id, toolName = call.name))
                        calls++
                    }
                    if (finished) break
                }
                if (!finished) throw ChatFailure("CHAT_TOOL_LIMIT", 422)
            }
            phase = "COMMIT"
            activeTool = null
            progress(ChatProgress.VALIDATING)
            // Re-check immediately before persisting/displaying; no token-claim permission cache.
            access.current(scope.accommodationId).also { if (it != scope) throw ChatFailure("CHAT_FORBIDDEN", 403) }
            if (!permissions.all(permitted)) throw ChatFailure("CHAT_FORBIDDEN", 403)
            val committed =
                store.commit(
                    ChatCommit(
                        scope,
                        lease,
                        conversation,
                        command.question,
                        safeQuestion,
                        answer,
                        outcome,
                        permissions,
                        bindings,
                        references,
                        summary,
                        summaryThrough,
                        summaryPermissions,
                    ),
                )
            phase = "RESPONSE"
            return result(scope, conversation.copy(bindings = bindings), committed)
        } catch (failure: Exception) {
            // Never log exception messages, SQL, prompts, arguments, or response bodies.
            org.slf4j.LoggerFactory.getLogger(ChatService::class.java).warn(
                "Chat failed request={} phase={} tool={} code={} exception={} origin={}",
                lease.id,
                phase,
                activeTool,
                (failure as? ChatFailure)?.code ?: "CHAT_UNAVAILABLE",
                failure.javaClass.simpleName,
                failure.stackTrace
                    .firstOrNull {
                        it.className.startsWith("com.diid.")
                    }?.let { "${it.className}:${it.lineNumber}" },
            )
            try {
                store.fail(scope, lease)
            } catch (_: Exception) {
                org.slf4j.LoggerFactory
                    .getLogger(
                        ChatService::class.java,
                    ).warn("Chat failure state could not be saved request={}", lease.id)
            }
            if (failure is ChatFailure) throw failure
            // Provider/SQL exception messages can contain prompts, parameters or upstream response bodies.
            throw ChatFailure(if (phase == "TOOL") "CHAT_TOOL_UNAVAILABLE" else "CHAT_UNAVAILABLE", 503)
        }
    }

    private fun invoke(
        scope: ChatScope,
        lease: RequestLease,
        phase: String,
        messages: List<ModelMessage>,
        definitions: List<ToolDefinition>,
        bindings: List<PrivateBinding>,
        maxOutput: Int,
    ): ModelReply {
        if (access.current(scope.accommodationId) != scope) throw ChatFailure("CHAT_FORBIDDEN", 403)
        // System text is composed here from prompt files and the hotel's own public contacts (its hotline looks like a phone).
        messages.filter { it.role != "system" }.forEach { safety.egress(it.text, bindings, projectedTool = it.role == "tool") }
        val bytes =
            messages.sumOf {
                it.text.toByteArray().size +
                    it.calls.sumOf { call ->
                        call.arguments
                            .toString()
                            .toByteArray()
                            .size + 200
                    } +
                    100
            } +
                definitions.sumOf { it.schema.toByteArray().size + it.description.toByteArray().size + 100 }
        if (bytes > ChatLimits.MODEL_CONTEXT_MAX_BYTES) throw ChatFailure("CHAT_CONTEXT_LIMIT", 422)
        val callId =
            ledger.reserve(
                scope,
                lease,
                phase,
                model.provider,
                model.model,
                bytes.toLong() + maxOutput + ChatLimits.QUOTA_RESERVE_MARGIN,
            )
        try {
            val reply = model.call(messages, definitions, maxOutput)
            ledger.settle(callId, reply.inputTokens, reply.outputTokens)
            return reply
        } catch (failure: Exception) {
            ledger.settle(callId, null, null)
            throw ChatFailure("CHAT_MODEL_UNAVAILABLE", 503)
        }
    }

    private fun result(
        scope: ChatScope,
        conversation: ConversationSnapshot,
        message: StoredMessage,
    ): ChatResult {
        if (!message.permissions.all { access.allowed(scope, it) }) throw ChatFailure("CHAT_FORBIDDEN", 403)
        val references =
            store.references(scope, message.id).filter { ref ->
                access.allowed(scope, ref.permission) &&
                    (ChatRecordActions.permissions[ref.targetType]?.let { access.allowed(scope, it) } ?: true)
            }
        val citations = references.map { ChatCitationResult(it.actionId, it.targetType, it.label, it.asOf) }
        return ChatResult(
            conversation.id,
            message.outcome.name,
            safety.hydrateWithReferences(
                message.content,
                conversation.bindings,
                references,
            ) {
                access.allowed(scope, it)
            },
            message.id,
            citations,
            message.createdAt,
            scope.accommodationId,
        )
    }

    override fun conversations(accommodationId: String) = store.list(access.current(accommodationId))

    override fun history(
        accommodationId: String,
        conversationId: String,
    ): List<ChatMessageResult> {
        val scope = access.current(accommodationId)
        val conversation = store.load(scope, conversationId)
        return conversation.messages.map { message ->
            if (!message.permissions.all { access.allowed(scope, it) }) {
                ChatMessageResult(
                    message.id,
                    message.role,
                    "Thông tin không còn được phép xem.",
                    "REJECT",
                    emptyList(),
                    message.createdAt,
                    scope.accommodationId,
                )
            } else if (message.role ==
                "USER"
            ) {
                ChatMessageResult(
                    message.id,
                    message.role,
                    message.content,
                    message.outcome.name,
                    emptyList(),
                    message.createdAt,
                    scope.accommodationId,
                )
            } else {
                result(scope, conversation, message).let {
                    ChatMessageResult(message.id, message.role, it.message, it.status, it.citations, it.createdAt, it.accommodationId)
                }
            }
        }
    }

    override fun resolve(
        accommodationId: String,
        actionId: String,
    ): ChatActionResult {
        val scope = access.current(accommodationId)
        val action = store.action(scope, actionId)
        val recordPermission = ChatRecordActions.permissions[action.targetType] ?: throw ChatFailure("CHAT_NOT_FOUND", 404)
        if (!access.allowed(scope, recordPermission) || !access.allowed(scope, action.permission)) throw ChatFailure("CHAT_FORBIDDEN", 403)
        // The target's existing API checks row visibility again when its drawer loads.
        return ChatActionResult(action.targetType, action.targetId, scope.accommodationId)
    }

    override fun delete(
        accommodationId: String,
        conversationId: String,
    ) = store.delete(access.current(accommodationId), conversationId)

    override fun cancel(
        accommodationId: String,
        clientRequestId: String,
    ) = store.cancel(access.current(accommodationId), clientRequestId)

    override fun update(
        accommodationId: String,
        conversationId: String,
        title: String?,
        pinned: Boolean?,
    ) {
        val scope = access.current(accommodationId)
        val name = title?.trim()
        // A name is shown as plain text in the sidebar; the same bound as the title taken from the first question.
        if (name != null && (name.isEmpty() || name.length > ChatLimits.TITLE_MAX_CHARS || name.any { it.code < 32 })) {
            throw ChatFailure("CHAT_INVALID_INPUT", 400)
        }
        if (name == null && pinned == null) throw ChatFailure("CHAT_INVALID_INPUT", 400)
        store.update(scope, conversationId, name, pinned)
    }

    override fun usagePercent(accommodationId: String) = ledger.usagePercent(access.current(accommodationId))

    override fun usagePending(accommodationId: String) = ledger.usagePending(access.current(accommodationId))

    private companion object {
        /** Server-written feedback for a tool call the model can fix; never echoes the arguments or data. */
        val RECOVERABLE_TOOL_ERRORS =
            mapOf(
                "CHAT_TOOL_ARGUMENTS" to
                    "{\"error\":\"invalid arguments: use only the codes and formats in the tool description; a record " +
                    "is the code the user gave or its alias from an earlier result\"}",
                "CHAT_NOT_FOUND" to "{\"error\":\"no such record in this hotel\"}",
            )

        const val STOP_CLARIFYING =
            "Mình vẫn chưa rõ ý bạn. Bạn có thể hỏi về tình hình hôm nay, phòng trống, khách đang ở, doanh thu hoặc hàng sắp hết. " +
                "Cần hỗ trợ thêm thì gửi yêu cầu ở mục Ticket hỗ trợ."

        /** Names only numbers the model itself wrote, never tool data, so the rewrite can drop exactly those. */
        const val NUMBER_REWRITE =
            "Các số sau không có trong kết quả tool: %s. Viết lại câu trả lời cùng định dạng JSON: bỏ các số đó, " +
                "không tự đếm hay tính, chỉ dùng số tool đã trả về."
    }
}
