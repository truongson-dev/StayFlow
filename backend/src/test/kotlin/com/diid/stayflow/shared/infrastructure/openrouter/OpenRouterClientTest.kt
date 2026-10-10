package com.diid.stayflow.shared.infrastructure.openrouter

import com.diid.stayflow.chatbot.adapter.outbound.llm.SpringAiChatModelAdapter
import com.diid.stayflow.chatbot.domain.model.ModelMessage
import com.diid.stayflow.pmsautomation.adapter.outbound.ai.JevNavigationModel
import com.diid.stayflow.pmsautomation.adapter.outbound.ai.OpenRouterNavigationDescriptionModel
import com.diid.stayflow.pmsautomation.domain.model.NavigationDecisionKind
import com.diid.stayflow.pmsautomation.domain.model.NavigationEvidence
import com.diid.stayflow.pmsautomation.domain.model.NavigationQuestion
import com.diid.stayflow.pmsautomation.domain.model.NavigationScreen
import com.diid.stayflow.pmsautomation.domain.model.navigationHash
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.ai.chat.messages.UserMessage
import org.springframework.ai.chat.prompt.Prompt
import org.springframework.ai.openai.OpenAiChatOptions
import java.math.BigDecimal
import java.net.InetSocketAddress

class OpenRouterClientTest {
    private val mapper = ObjectMapper()

    @Test fun `all three tasks share credentials endpoint base and model policy with real HTTP serialization`() {
        val requests = mutableListOf<Triple<String, String?, JsonNode>>()
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/") { exchange ->
            val input = mapper.readTree(exchange.requestBody)
            requests.add(Triple(exchange.requestURI.path, exchange.requestHeaders.getFirst("Authorization"), input))
            val response =
                if (exchange.requestURI.path.endsWith("systemone")) {
                    """{"model":"typesafe/jev-fixture","answers":{"decision":{"type":"noul","noul":1}},"usage":{"input_tokens":12,"output_tokens":2,"cost":0.00001}}"""
                } else {
                    """{"id":"fixture","object":"chat.completion","created":0,"model":"deepseek/deepseek-v4.1-flash-1017","choices":[{"index":0,"message":{"role":"assistant","content":"Danh sách phòng"},"finish_reason":"stop"}],"usage":{"prompt_tokens":20,"completion_tokens":5,"total_tokens":25,"cost":0.00015}}"""
                }
            val bytes = response.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
        try {
            val client = OpenRouterClient("http://127.0.0.1:${server.address.port}/api/v1/", "fixture-only", mapper)
            val model = "deepseek/deepseek-v4.1-flash-1017"
            val chat = SpringAiChatModelAdapter(model, client, mapper)
            val reply = chat.call(listOf(ModelMessage("user", "Hello")), emptyList(), 128)
            assertEquals(20L, reply.inputTokens)
            val canonical = """{"version":"aria-semantic-v3","frames":[]}"""
            val evidence =
                NavigationEvidence(
                    navigationHash(canonical),
                    canonical,
                    emptyList(),
                    NavigationScreen(navigationHash("screen"), "/", emptyList()),
                )
            assertEquals("Danh sách phòng", OpenRouterNavigationDescriptionModel(client, model).describe(evidence, null))
            val answer =
                JevNavigationModel(client, "jev-latest").decide(
                    "Rooms",
                    emptyList(),
                    NavigationQuestion(
                        "request",
                        NavigationDecisionKind.GOAL,
                        evidence,
                        null,
                        null,
                        emptyList(),
                        "Room screen",
                    ),
                    null,
                )
            assertEquals("YES", answer.answer)
            assertEquals(listOf("/api/v1/chat/completions", "/api/v1/chat/completions", "/api/v1/systemone"), requests.map { it.first })
            assertTrue(requests.all { it.second == "Bearer fixture-only" })
            for (request in requests.take(2)) {
                assertEquals(model, request.third.path("model").asText())
                assertEquals(
                    false,
                    request.third
                        .path("reasoning")
                        .path("enabled")
                        .asBoolean(true),
                )
            }
            assertEquals("jev-latest", requests[2].third.path("model").asText())
            assertTrue(requests[2].third.path("reasoning").isMissingNode)
            val response =
                client.chat(
                    OpenRouterTask.PMS_DESCRIPTION,
                    Prompt(
                        listOf(UserMessage("Room screen")),
                        OpenAiChatOptions
                            .builder()
                            .model(model)
                            .maxTokens(250)
                            .build(),
                    ),
                )
            val usage = OpenRouterUsage.fromChat(response)
            assertEquals(20L, usage.inputTokens)
            assertEquals(5L, usage.outputTokens)
            assertEquals(BigDecimal("0.00015"), usage.costUsd?.stripTrailingZeros())
        } finally {
            server.stop(0)
        }
    }

    @Test fun `provider failures are sanitized for both protocols without echoing the response body`() {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/") { exchange ->
            val bytes = "sensitive-provider-body".toByteArray()
            exchange.sendResponseHeaders(401, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
        try {
            val client = OpenRouterClient("http://127.0.0.1:${server.address.port}/api/v1", "fixture-only", mapper)
            val first =
                assertThrows(OpenRouterFailure::class.java) { client.systemOne(OpenRouterTask.PMS_NAVIGATION, "jev-latest", emptyMap()) }
            val second =
                assertThrows(OpenRouterFailure::class.java) {
                    client.chat(
                        OpenRouterTask.CHATBOT,
                        Prompt(listOf(UserMessage("Hello")), OpenAiChatOptions.builder().model("test").build()),
                    )
                }
            for (failure in listOf(first, second)) {
                assertEquals("OpenRouter provider unavailable", failure.message)
                assertNull(failure.cause)
            }
        } finally {
            server.stop(0)
        }
    }

    @Test fun `configured remote HTTP and credentials in endpoint URLs are rejected`() {
        for (url in listOf(
            "http://remote.example/api/v1",
            "https://user:secret@example.test/api/v1",
            "https://example.test/api/v1?token=test",
        )) {
            assertThrows(IllegalArgumentException::class.java) { OpenRouterClient(url, "fixture-only", mapper) }
        }
        assertThrows(IllegalArgumentException::class.java) { OpenRouterClient("https://example.test/api/v1", "", mapper) }
    }
}
