package com.diid.stayflow.chatbot.adapter.outbound.knowledge

import com.diid.stayflow.chatbot.application.port.outbound.ChatAccess
import com.diid.stayflow.chatbot.application.port.outbound.ChatReadTools
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.domain.model.ChatHelpDocs
import com.diid.stayflow.chatbot.domain.model.ChatReference
import com.diid.stayflow.chatbot.domain.model.ChatScope
import com.diid.stayflow.chatbot.domain.model.PrivateBinding
import com.diid.stayflow.chatbot.domain.model.ToolDefinition
import com.diid.stayflow.chatbot.domain.model.ToolEvidence
import com.diid.stayflow.chatbot.domain.model.ToolInvocation
import com.fasterxml.jackson.databind.ObjectMapper
import java.text.Normalizer
import java.time.Clock
import java.util.UUID
import kotlin.math.ln

/**
 * BM25 search over the public Markdown in `resources/stayflow-rag` (generated from the console pages by
 * `pnpm stayflow-rag:generate`). Documents are chunked once at startup: one chunk per `#`/`##`/`###` heading, long
 * sections split at blank lines, every chunk keeping its heading path. The documents are public and identical for
 * every hotel, so using the assistant is the only permission and nothing hotel-specific is read.
 */
class HelpDocsChatTools(
    private val access: ChatAccess,
    private val mapper: ObjectMapper,
    private val clock: Clock,
    /** File name to Markdown. */
    documents: Map<String, String>,
) : ChatReadTools {
    private class Chunk(
        val source: String,
        val crumb: String,
        val text: String,
        val terms: Map<String, Int>,
        val length: Int,
    )

    private val chunks: List<Chunk>
    private val documentFrequency: Map<String, Int>
    private val averageLength: Double

    init {
        chunks =
            documents.toSortedMap().flatMap { (name, markdown) -> chunk(name, markdown) }.map { (source, crumb, text) ->
                // The heading path names what a chunk answers, so it counts twice.
                val tokens = terms(crumb) + terms(crumb) + terms(text)
                Chunk(source, crumb, text, tokens.groupingBy { it }.eachCount(), tokens.size)
            }
        require(chunks.isNotEmpty()) { "Help documents are empty" }
        documentFrequency =
            chunks
                .flatMap { it.terms.keys }
                .groupingBy { it }
                .eachCount()
        averageLength = chunks.sumOf { it.length }.toDouble() / chunks.size
    }

    override fun definitions() =
        listOf(
            ToolDefinition(
                ChatHelpDocs.TOOL,
                "Search StayFlow's public FAQ, user guide, privacy policy and terms of use. Use for how to use a screen " +
                    "or feature, login/password help, roles, plans, product terms and personal-data policy. query: short " +
                    "Vietnamese keywords. Returns the best matching passages; never hotel data.",
                mapper.writeValueAsString(
                    mapOf(
                        "type" to "object",
                        "properties" to mapOf("query" to mapOf("type" to "string", "maxLength" to MAX_QUERY)),
                        "required" to listOf("query"),
                        "additionalProperties" to false,
                    ),
                ),
                PERMISSION,
            ),
        )

    override fun read(
        scope: ChatScope,
        call: ToolInvocation,
        bindings: List<PrivateBinding>,
    ): ToolEvidence {
        if (call.name != ChatHelpDocs.TOOL) throw ChatFailure("CHAT_TOOL_DENIED", 403)
        if (access.current(scope.accommodationId) != scope || !access.allowed(scope, PERMISSION)) {
            throw ChatFailure("CHAT_TOOL_DENIED", 403)
        }
        val query = call.arguments["query"]
        // A private alias is never a search term: the documents cannot contain it and it must stay in its binding.
        if (call.arguments.keys != setOf("query") || query.isNullOrBlank() || query.length > MAX_QUERY ||
            query.contains("{{")
        ) {
            throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
        }
        val refs = mutableListOf<ChatReference>()

        fun cite(
            type: String,
            id: String,
            label: String,
        ): String {
            // Letters only: a digit in a source key would read as an unsupported figure in the answer.
            val key = "source_help_" + UUID.randomUUID().toString().filter { it.isLetter() }
            refs.add(ChatReference(UUID.randomUUID().toString(), key, label, type, id, PERMISSION, clock.instant()))
            return key
        }
        val passages =
            search(query).map {
                mapOf(
                    "source" to cite(ChatHelpDocs.TARGET_TYPE, "${it.source}#${it.crumb}", it.crumb),
                    "section" to it.crumb,
                    "text" to it.text,
                )
            }
        // Even an empty search has provenance, so "the documents do not cover this" is a cited answer.
        val root = cite("TOOL_RESULT", ChatHelpDocs.TOOL, "Tài liệu StayFlow")
        return ToolEvidence(
            mapper.writeValueAsString(
                mapOf(
                    "data" to
                        mapOf(
                            "passages" to passages,
                            "meaning" to
                                if (passages.isEmpty()) {
                                    "no matching passage in the public documents"
                                } else {
                                    "public StayFlow documents; answer only from these passages and list the source of " +
                                        "each passage used in sources, never inside the message"
                                },
                        ),
                    "source" to root,
                ),
            ),
            refs,
            emptyList(),
            PERMISSION,
        )
    }

    /** BM25; matches scoring far below the best one are noise for the answer and are dropped. */
    private fun search(query: String): List<Chunk> {
        val wanted = terms(query).distinct()
        val scored =
            chunks
                .map { chunk ->
                    chunk to
                        wanted.sumOf { term ->
                            val frequency = chunk.terms[term] ?: return@sumOf 0.0
                            val df = documentFrequency.getValue(term)
                            ln(1 + (chunks.size - df + 0.5) / (df + 0.5)) * frequency * (K1 + 1) /
                                (frequency + K1 * (1 - B + B * chunk.length / averageLength))
                        }
                }.filter { it.second > 0 }
                .sortedByDescending { it.second }
        val best = scored.firstOrNull()?.second ?: return emptyList()
        return scored.filter { it.second >= best * RELATIVE_FLOOR }.take(MAX_PASSAGES).map { it.first }
    }

    private companion object {
        const val PERMISSION = "chatbot.chat.use"
        const val MAX_QUERY = 100
        const val MAX_CHUNK_CHARS = 1_000
        const val MAX_PASSAGES = 4
        const val RELATIVE_FLOOR = 0.35
        const val K1 = 1.2
        const val B = 0.75
        val HEADING = Regex("^(#{1,3}) (.+)$")
        val FRONT_MATTER = Regex("\\A---\\n(.*?)\\n---\\n", RegexOption.DOT_MATCHES_ALL)

        /** (page, heading path, text) per chunk; the page comes from the `source` front matter. */
        fun chunk(
            name: String,
            markdown: String,
        ): List<Triple<String, String, String>> {
            val front = FRONT_MATTER.find(markdown)
            val source =
                front
                    ?.groupValues
                    ?.get(1)
                    ?.lines()
                    ?.firstNotNullOfOrNull { it.removePrefix("source:").takeIf { s -> s != it }?.trim() }
                    ?: name
            val result = mutableListOf<Triple<String, String, String>>()
            val path = arrayOfNulls<String>(3)
            val body = mutableListOf<String>()

            fun flush() {
                val text = body.joinToString("\n").trim()
                body.clear()
                if (text.isEmpty()) return
                val crumb = path.filterNotNull().joinToString(" › ")
                // Split only between paragraphs, so a list or a table never loses its first lines.
                var piece = ""
                for (paragraph in text.split(Regex("\\n{2,}"))) {
                    if (piece.isNotEmpty() && piece.length + paragraph.length > MAX_CHUNK_CHARS) {
                        result.add(Triple(source, crumb, piece))
                        piece = ""
                    }
                    piece = if (piece.isEmpty()) paragraph else "$piece\n\n$paragraph"
                }
                if (piece.isNotEmpty()) result.add(Triple(source, crumb, piece))
            }
            for (line in markdown.substring(front?.range?.last?.plus(1) ?: 0).lines()) {
                val heading = HEADING.find(line)
                if (heading == null) {
                    body.add(line)
                    continue
                }
                flush()
                val level = heading.groupValues[1].length
                path[level - 1] = heading.groupValues[2].trim()
                for (deeper in level until path.size) path[deeper] = null
            }
            flush()
            return result
        }

        /** Diacritic-free syllables plus adjacent pairs: most Vietnamese words are two syllables. */
        fun terms(text: String): List<String> {
            val words =
                Normalizer
                    .normalize(text, Normalizer.Form.NFD)
                    .replace(Regex("\\p{M}"), "")
                    .lowercase()
                    .replace('đ', 'd')
                    .split(Regex("[^\\p{L}\\p{N}]+"))
                    .filter { it.isNotEmpty() }
            return words + words.zipWithNext { a, b -> "${a}_$b" }
        }
    }
}
