package com.diid.stayflow.chatbot

import com.diid.stayflow.chatbot.adapter.outbound.knowledge.HelpDocsChatTools
import com.diid.stayflow.chatbot.application.port.outbound.ChatAccess
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.application.service.ChatSafety
import com.diid.stayflow.chatbot.domain.model.ChatHelpDocs
import com.diid.stayflow.chatbot.domain.model.ChatScope
import com.diid.stayflow.chatbot.domain.model.ToolInvocation
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class HelpDocsChatToolsTest {
    private val scope = ChatScope("OWNER", "owner-a", "hotel-a")
    private var allowed = true
    private val access =
        object : ChatAccess {
            override fun current(accommodationId: String) = scope

            override fun allowed(
                scope: ChatScope,
                permission: String,
            ) = allowed && permission == "chatbot.chat.use"
        }
    private val mapper = ObjectMapper()

    /** The generated documents the backend ships, not a fixture, so a regenerated file is checked too. */
    private val documents =
        PathMatchingResourcePatternResolver().getResources("classpath:stayflow-rag/*.md").associate { resource ->
            resource.filename!! to resource.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        }
    private val tools =
        HelpDocsChatTools(access, mapper, Clock.fixed(Instant.parse("2026-11-02T07:00:00Z"), ZoneOffset.UTC), documents)

    private fun search(query: String) = tools.read(scope, ToolInvocation("call-1", ChatHelpDocs.TOOL, mapOf("query" to query)))

    private fun sections(query: String) = search(query).references.filter { it.targetType == ChatHelpDocs.TARGET_TYPE }.map { it.label }

    @Test fun `ships the FAQ, user guide, privacy policy and terms`() {
        assertEquals(
            setOf("cau-hoi-thuong-gap.md", "huong-dan-su-dung.md", "chinh-sach-bao-mat.md", "dieu-khoan-su-dung.md"),
            documents.keys,
        )
    }

    @Test fun `finds the section a basic question asks about, with or without diacritics`() {
        assertTrue(sections("quên mật khẩu").first().endsWith("› Quên mật khẩu"))
        assertTrue(sections("khach co phai cai app khong").first().endsWith("› Khách có phải cài ứng dụng không?"))
        assertTrue(sections("hoàn tiền huỷ gói").first().contains("Phí sử dụng StayFlow"))
        assertTrue(sections("thời gian lưu trữ dữ liệu cá nhân").any { it.contains("Thời gian lưu trữ và xóa dữ liệu") })
    }

    @Test fun `returns at most four passages, each cited with its page and heading path`() {
        val evidence = search("đăng nhập")
        val passages = evidence.references.filter { it.targetType == ChatHelpDocs.TARGET_TYPE }
        assertTrue(passages.size in 1..4)
        passages.forEach {
            assertTrue(it.targetId.startsWith("/huong-dan-su-dung#") || it.targetId.startsWith("/"), it.targetId)
            assertTrue(it.sourceKey.none(Char::isDigit), it.sourceKey)
            assertTrue(evidence.safeText.contains(it.sourceKey))
        }
        assertTrue(evidence.references.any { it.targetType == "TOOL_RESULT" && evidence.safeText.contains(it.sourceKey) })
    }

    @Test fun `an unmatched query is still a cited, empty result`() {
        val evidence = search("zzqx")
        assertEquals(emptyList<String>(), sections("zzqx"))
        assertTrue(evidence.safeText.contains("no matching passage"))
        assertEquals(1, evidence.references.size)
    }

    @Test fun `every answer passes the private-data guard the agent applies to tool output`() {
        val safety = ChatSafety()
        listOf("quên mật khẩu", "dữ liệu cá nhân", "điều khoản", "liên hệ hỗ trợ", "bảng giá gói", "đăng nhập").forEach {
            safety.egress(search(it).safeText, emptyList(), projectedTool = true)
        }
    }

    @Test fun `rejects aliases, extra or oversized arguments and callers without the assistant permission`() {
        listOf(
            mapOf("query" to "{{p_0123456789abcdef0123456789abcdef}}"),
            mapOf("query" to " "),
            mapOf("query" to "a".repeat(101)),
            mapOf("query" to "mật khẩu", "date" to "2026-11-02"),
        ).forEach { arguments ->
            assertThrows(ChatFailure::class.java) { tools.read(scope, ToolInvocation("call-1", ChatHelpDocs.TOOL, arguments)) }
        }
        allowed = false
        assertThrows(ChatFailure::class.java) { search("mật khẩu") }
    }
}
