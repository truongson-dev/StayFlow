package com.diid.stayflow.chatbot

import com.diid.stayflow.chatbot.adapter.outbound.llm.SpringAiChatModelAdapter
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.domain.model.ModelMessage
import com.diid.stayflow.chatbot.domain.model.ToolDefinition
import com.diid.stayflow.chatbot.domain.model.ToolInvocation
import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterClient
import com.fasterxml.jackson.databind.ObjectMapper
import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress

class SpringAiChatModelAdapterTest {
    @Test fun `empty or malformed model draft is a controlled output failure`() {
        val model =
            SpringAiChatModelAdapter("test", OpenRouterClient("https://example.invalid", "fixture-only", ObjectMapper()), ObjectMapper())
        for (value in listOf("", " ", "null", "[]", "not json", """{"message":"","sources":[]}""")) {
            assertEquals(
                "CHAT_INVALID_OUTPUT",
                assertThrows(com.diid.stayflow.chatbot.application.result.ChatFailure::class.java) {
                    model.draft(value)
                }.code,
            )
        }
    }

    @Test fun `provider receives explicit reasoning setting and tool evidence before final answer`() {
        val json = ObjectMapper()
        val requests = mutableListOf<com.fasterxml.jackson.databind.JsonNode>()
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/") { exchange ->
            requests.add(json.readTree(exchange.requestBody))
            val body =
                """{"id":"test","object":"chat.completion","created":0,"model":"test","choices":[{"index":0,"message":{"role":"assistant","content":"HOTEL_READ"},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":6,"total_tokens":16}}"""
                    .toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }
        server.start()
        try {
            val model =
                SpringAiChatModelAdapter(
                    "deepseek/deepseek-v4.1-flash-1017",
                    OpenRouterClient("http://127.0.0.1:${server.address.port}", "fixture-only", json),
                    json,
                )
            val tool =
                ToolDefinition(
                    "list_staff",
                    "Staff",
                    """{"type":"object","properties":{},"additionalProperties":false}""",
                    "staff.account.read",
                )
            val start = listOf(ModelMessage("system", "Use authorized evidence."), ModelMessage("user", "List staff"))
            model.call(start, listOf(tool), 512)
            val withEvidence =
                start + ModelMessage("assistant", "", listOf(ToolInvocation("call1", "list_staff", emptyMap()))) +
                    ModelMessage("tool", "{\"shown_count\":0}", callId = "call1", toolName = "list_staff")
            model.call(withEvidence, listOf(tool), 1600)
            model.call(withEvidence, emptyList(), 1600)
            val url = "http://127.0.0.1:${server.address.port}"
            val client = OpenRouterClient(url, "fixture-only", json)
            SpringAiChatModelAdapter("deepseek/deepseek-v4.1-flash-1017", client, json).call(start, emptyList(), 128)
            SpringAiChatModelAdapter("other-model", client, json).call(start, emptyList(), 128)
            assertEquals(false, requests[3]["reasoning"]["enabled"].asBoolean())
            assertTrue(requests[4].path("reasoning").isMissingNode)
            val budget = requests[3].path("max_tokens").takeUnless { it.isMissingNode } ?: requests[3].path("max_completion_tokens")
            assertEquals(128, budget.asInt())
            assertEquals("required", requests[0]["tool_choice"].asText())
            assertEquals("auto", requests[1]["tool_choice"].asText())
            assertEquals(false, requests[0]["reasoning"]["enabled"].asBoolean())
            assertEquals("tool", requests[1]["messages"].last()["role"].asText())
            assertEquals("{\"shown_count\":0}", requests[1]["messages"].last()["content"].asText())
            assertTrue(requests[2].path("tools").isMissingNode || requests[2].path("tools").isEmpty)
            assertEquals("json_schema", requests[2]["response_format"]["type"].asText())
        } finally {
            server.stop(0)
        }
    }
}
