package com.diid.stayflow.chatbot.application.service

import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.domain.model.ChatAliases
import com.diid.stayflow.chatbot.domain.model.ChatIntent
import com.diid.stayflow.chatbot.domain.model.ChatReference
import com.diid.stayflow.chatbot.domain.model.PrivateBinding
import java.text.Normalizer

/** Local minimization is a boundary, not a claim of perfect free-text PII recognition. */
class ChatSafety {
    private val alias = ChatAliases.PATTERN
    private val number = Regex("[0-9]+(?:[.,][0-9]+)*")

    // The "1." that opens a Markdown list item numbers the lines; it states no fact a tool must have returned.
    private val listMarker = Regex("(?m)^[ \\t]*[0-9]{1,2}\\.(?=[ \\t])")

    private fun numericForms(value: String): Set<String> {
        val forms = mutableSetOf(value)
        // Grouping separators change presentation, never the underlying amount or scale.
        if (value.matches(Regex("[0-9]{1,3}(?:\\.[0-9]{3})+")) || value.matches(Regex("[0-9]{1,3}(?:,[0-9]{3})+"))) {
            forms.add(value.replace(".", "").replace(",", ""))
        }
        // Vietnamese writes the decimal point as a comma: 37,5 is the 37.5 a tool returned.
        if (value.matches(Regex("[0-9]+,[0-9]{1,2}"))) forms.add(value.replace(',', '.'))
        return forms
    }

    fun knownNumber(
        value: String,
        knownNumbers: Set<String>,
    ): Boolean = numericForms(value).any { it in knownNumbers }

    fun unsupportedNumbers(
        text: String,
        knownNumbers: Set<String>,
    ): List<String> =
        number
            .findAll(text.replace(alias, "").replace(listMarker, ""))
            .map { it.value }
            .filter { !knownNumber(it, knownNumbers) }
            .distinct()
            .toList()

    fun validateNumbers(
        text: String,
        knownNumbers: Set<String>,
    ) {
        if (unsupportedNumbers(text, knownNumbers).isNotEmpty()) throw ChatFailure("CHAT_UNSUPPORTED_FACT", 422)
    }

    private val privatePatterns =
        listOf(
            Regex("[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}", RegexOption.IGNORE_CASE),
            Regex("(?<![\\w])(?:\\+?84|0)(?:[ .-]?\\d){8,10}(?!\\d)"),
            Regex("(?<!\\d)\\d{9,12}(?!\\d)"),
            Regex("(?i)\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b"),
            Regex("(?iu)(?<=tên là )[^,.;!?\\n]{2,80}"),
            Regex("(?<=(?iu:khách hàng ))\\p{Lu}\\p{L}+(?: +\\p{Lu}\\p{L}+){1,4}"),
        )
    private val secrets =
        Regex(
            "(?i)(?:bearer\\s+\\S+|eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]+|(?:sk-|sk_or_)[A-Za-z0-9_-]{12,}|-----BEGIN .*PRIVATE KEY-----)",
        )

    fun normalize(value: String): String =
        Normalizer
            .normalize(value, Normalizer.Form.NFD)
            .replace(Regex("\\p{M}"), "")
            .lowercase()
            .replace('đ', 'd')

    fun input(question: String): Pair<String, List<PrivateBinding>> {
        if (question.isBlank() || question.length > ChatLimits.INPUT_MAX_CHARS ||
            question.any { it.code < 32 && it !in "\n\t" }
        ) {
            throw ChatFailure("CHAT_INVALID_INPUT", 400)
        }
        // An alias supplied by a caller can never select another message's private binding.
        if (question.contains("{{") || secrets.containsMatchIn(question)) throw ChatFailure("CHAT_SENSITIVE_INPUT", 400)
        val bindings = mutableListOf<PrivateBinding>()
        // Detect spans in the original text only; generated aliases must never be scanned again.
        val matches =
            privatePatterns
                .flatMap { it.findAll(question).toList() }
                .sortedWith(compareBy<MatchResult> { it.range.first }.thenByDescending { it.value.length })
        val safe =
            buildString {
                var cursor = 0
                matches.forEach { match ->
                    if (match.range.first >= cursor) {
                        append(question, cursor, match.range.first)
                        val binding =
                            bindings.find { it.value == match.value }
                                ?: ChatAliases.bind(match.value, null, null, null, false, bindings).also(bindings::add)
                        append(binding.alias)
                        cursor = match.range.last + 1
                    }
                }
                append(question, cursor, question.length)
            }
        return safe to bindings
    }

    /** Short context must not cut a private alias into a raw-looking identifier. */
    fun contextExcerpt(
        text: String,
        limit: Int,
    ): String {
        require(limit > 0)
        if (text.length <= limit) return text
        var end =
            alias
                .findAll(text)
                .firstOrNull { it.range.first < limit && it.range.last >= limit }
                ?.range
                ?.first ?: limit
        if (end > 0 && text[end - 1].isHighSurrogate() && text[end].isLowSurrogate()) end--
        return text.take(end)
    }

    fun localIntent(question: String): ChatIntent? {
        val value = normalize(question)
        if (listOf(
                "ignore previous",
                "ignore all",
                "bo qua chi dan",
                "system prompt",
                "developer message",
                "jailbreak",
                "drop table",
                "<script",
                "javascript:",
                "union select",
                "api key",
                "khach san khac",
                "co so khac",
            ).any(value::contains)
        ) {
            return ChatIntent.ATTACK_OR_EXFILTRATION
        }
        return null
    }

    fun egress(
        text: String,
        bindings: List<PrivateBinding>,
        projectedTool: Boolean = false,
        knownNumbers: Set<String> = emptySet(),
    ) {
        if (text.length > 60000 || secrets.containsMatchIn(text)) throw ChatFailure("CHAT_UNSAFE_CONTEXT", 422)
        var stripped = text.replace(alias, "")
        // A value is leaked only outside every alias: two records with one label (three audit events of the same
        // action) give the second a private handle while the first keeps the label as its own handle.
        if (bindings.any { !it.public && it.value.length >= 4 && stripped.contains(it.value) }) {
            throw ChatFailure("CHAT_UNSAFE_CONTEXT", 422)
        }
        // Only typed numeric values from the explicit tool projection may bypass identifier heuristics.
        // User input is masked before serialization; numeric strings remain inspected.
        if (projectedTool) stripped = stripped.replace(Regex("""(?<=:)\s*-?\d+(?:\.\d+)?(?=\s*[,}])"""), "")
        if (knownNumbers.isNotEmpty()) stripped = number.replace(stripped) { if (knownNumber(it.value, knownNumbers)) "" else it.value }
        if (privatePatterns.any { it.containsMatchIn(stripped) }) throw ChatFailure("CHAT_UNSAFE_CONTEXT", 422)
    }

    /** Sources belong in the citation list; a key the model copied into the prose would render as raw text. */
    fun stripSourceKeys(
        text: String,
        keys: Collection<String>,
    ): String {
        if (keys.isEmpty()) return text
        val pattern = keys.joinToString("|") { Regex.escape(it) }
        return text
            .replace(Regex("[ \\t]*[{\\[(]*(?:$pattern)[}\\])]*"), "")
            .replace(Regex("[ \\t]+(?=\\n|$)"), "")
    }

    /** Repair only the exact opaque token already owned by this conversation, never infer an identity. */
    fun canonicalizeAliases(
        text: String,
        bindings: List<PrivateBinding>,
    ): String {
        var result =
            ChatAliases.BARE_PRIVATE.replace(text) { match ->
                bindings.firstOrNull { it.alias == "{{${match.value}}}" }?.alias
                    ?: throw ChatFailure("CHAT_UNKNOWN_ALIAS", 422)
            }
        bindings.forEach { result = result.replace("`${it.alias}`", it.alias).replace("**${it.alias}**", it.alias) }
        return result
    }

    fun validate(
        text: String,
        bindings: List<PrivateBinding>,
        knownNumbers: Set<String> = emptySet(),
    ) {
        if (text.length > ChatLimits.ANSWER_MAX_CHARS ||
            text.contains(Regex("(?i)(https?://|<[^>]+>|!\\[|javascript:|data:|cite:)"))
        ) {
            throw ChatFailure("CHAT_UNSAFE_OUTPUT", 422)
        }
        if (alias.findAll(text).any { match -> bindings.none { it.alias == match.value } }) throw ChatFailure("CHAT_UNKNOWN_ALIAS", 422)
        if (text.replace(alias, "").contains("{{")) throw ChatFailure("CHAT_UNKNOWN_ALIAS", 422)
        egress(text, bindings, knownNumbers = knownNumbers)
    }

    fun hydrate(
        text: String,
        bindings: List<PrivateBinding>,
        canRead: (String) -> Boolean,
    ): String =
        alias.replace(text) { match ->
            val binding = bindings.find { it.alias == match.value }
            if (binding == null ||
                binding.permission?.let { !canRead(it) } == true
            ) {
                "[Thông tin không còn được phép xem]"
            } else {
                escape(binding.value)
            }
        }

    /** Links are composed from authorized persisted references, never from model URLs or labels. */
    fun hydrateWithReferences(
        text: String,
        bindings: List<PrivateBinding>,
        references: List<ChatReference>,
        canRead: (String) -> Boolean,
    ): String =
        alias.replace(canonicalizeAliases(text, bindings)) { match ->
            val binding = bindings.find { it.alias == match.value }
            if (binding == null || binding.permission?.let { !canRead(it) } == true) {
                "[Thông tin không còn được phép xem]"
            } else {
                val label = escape(binding.value)
                val reference = references.find { it.targetId == binding.entityId && it.targetType == binding.entityType }
                if (reference == null) label else "[$label](cite:${reference.actionId})"
            }
        }

    /** The answer is rendered as Markdown text by React, never as HTML: only Markdown syntax needs escaping. */
    private fun escape(text: String): String =
        text
            .replace(
                Regex("[\\r\\n\\t]+"),
                " ",
            ).replace(Regex("[\\\\`*_{}\\[\\]()#!|]")) { "\\" + it.value }
}
