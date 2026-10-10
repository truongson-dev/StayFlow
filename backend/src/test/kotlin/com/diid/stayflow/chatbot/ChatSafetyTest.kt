package com.diid.stayflow.chatbot

import com.diid.stayflow.chatbot.adapter.outbound.persistence.ChatCipher
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.application.service.ChatSafety
import com.diid.stayflow.chatbot.domain.model.ChatAliases
import com.diid.stayflow.chatbot.domain.model.PrivateBinding
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.util.Base64

class ChatSafetyTest {
    private val safety = ChatSafety()

    @Test fun `a label shared by two records is not a leak of the second one's private handle`() {
        val first = ChatAliases.bind("staff.work_shift.expire", "audit.event.read", "AUDIT_EVENT", "e-1", true, emptyList())
        val second = ChatAliases.bind("staff.work_shift.expire", "audit.event.read", "AUDIT_EVENT", "e-2", true, listOf(first))
        assertEquals("{{staff.work_shift.expire}}", first.alias)
        assertFalse(second.public)
        ChatSafety().egress("""{"items":[{"name":"${first.alias}"},{"name":"${second.alias}"}]}""", listOf(first, second), true)
        assertThrows(ChatFailure::class.java) {
            ChatSafety().egress("raw staff.work_shift.expire", listOf(first, second), true)
        }
    }

    @Test fun `a numbered list item is formatting while the same number inside a line is still a fact`() {
        ChatSafety().validateNumbers("Có 12 báo cáo:\n\n1. Doanh thu\n2. Công suất\n  10. Thuế", setOf("12"))
        assertThrows(ChatFailure::class.java) { ChatSafety().validateNumbers("Toàn bộ 7 ngày", setOf("12")) }
        assertThrows(ChatFailure::class.java) { ChatSafety().validateNumbers("Phòng 1. Đã dọn", setOf("12")) }
    }

    @Test fun `grouped currency must match the complete amount not a numeric fragment`() {
        for (value in listOf("225000", "225.000", "225,000", "1.234.567.890")) {
            safety.validateNumbers("Thu **$value đ**.", setOf("225000", "1234567890"))
            safety.validate("Thu **$value đ**.", emptyList(), setOf("225000", "1234567890"))
        }
        for (value in listOf("225.001", "225.000.000", "225.00", "123.456.789.012")) {
            assertEquals(
                "CHAT_UNSUPPORTED_FACT",
                assertThrows(ChatFailure::class.java) {
                    safety.validateNumbers(value, setOf("225000", "225", "000", "001", "123", "456", "789", "012"))
                }.code,
            )
        }
    }

    @Test fun `source keys copied into the answer text are removed but aliases stay`() {
        val alias = "{{p_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}}"
        val keys = listOf("source_help_babefadbdaef", "source_help_caffeaead")
        assertEquals(
            "Khách quét mã QR.\n\nNhân viên dùng ứng dụng $alias.",
            safety.stripSourceKeys(
                "Khách quét mã QR. {source_help_babefadbdaef}\n\nNhân viên dùng ứng dụng $alias. [source_help_caffeaead]",
                keys,
            ),
        )
        assertEquals("Không đổi", safety.stripSourceKeys("Không đổi", emptyList()))
    }

    @Test fun `short context never splits an alias or unicode surrogate pair`() {
        val binding = PrivateBinding("{{p_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}}", "demo@example.invalid")
        val prefix = "x".repeat(790)
        val text = prefix + binding.alias + "rest"
        val excerpt = safety.contextExcerpt(text, 800)
        assertEquals(prefix, excerpt)
        safety.egress(excerpt, listOf(binding))
        assertEquals("hello", safety.contextExcerpt("hello😀there", 6))
        assertEquals(text, safety.contextExcerpt(text, text.length))
    }

    @Test fun `identifiers are replaced locally before any model sees input`() {
        val raw = "Tìm khách email demo@example.invalid CCCD 123456789012 số điện thoại 0901234567"
        val (safe, bindings) = safety.input(raw)
        assertEquals(3, bindings.size)
        assertFalse(safe.contains("demo@example.invalid"))
        assertFalse(safe.contains("123456789012"))
        assertFalse(safe.contains("0901234567"))
        safety.egress(safe, bindings)
        assertThrows(ChatFailure::class.java) { safety.egress(raw, bindings) }
    }

    @Test fun `guest topic words are not mistaken for personal names`() {
        val question = "Liệt kê hồ sơ khách hàng của khách sạn."
        val (safe, bindings) = safety.input(question)
        assertEquals(question, safe)
        assertTrue(bindings.isEmpty())
        safety.validate("Không có hồ sơ khách hàng nào được tìm thấy.", emptyList())
        val (named, names) = safety.input("Tìm KHÁCH HÀNG Nguyễn Văn An.")
        assertEquals(1, names.size)
        assertFalse(named.contains("Nguyễn Văn An"))
    }

    @Test fun `private values get short distinct aliases and record labels stand for themselves`() {
        val first = ChatAliases.bind("Lê Văn An", "guest.guest.read", null, null, false, emptyList())
        assertTrue(first.alias.matches(Regex("\\{\\{p_[a-z]{6}}}")))
        assertFalse(first.public)
        assertEquals(first, ChatAliases.bind("Lê Văn An", "guest.guest.read", null, null, false, listOf(first)))
        val room = ChatAliases.bind("307", "property.room.read", "ROOM", "room-a", true, listOf(first))
        assertEquals("{{307}}", room.alias)
        assertTrue(room.public)
        // The same label for another record, or a label shaped like a private alias, falls back to a private one.
        assertFalse(ChatAliases.bind("307", "property.room.read", "ROOM", "room-b", true, listOf(room)).public)
        assertFalse(ChatAliases.bind("p_abcdef", null, "ROOM", "room-c", true, emptyList()).public)
        safety.validate("Phòng {{307}}", listOf(room))
    }

    @Test fun `user cannot impersonate private aliases or send bearer credentials`() {
        assertThrows(ChatFailure::class.java) { safety.input("{{p_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}}") }
        assertThrows(ChatFailure::class.java) { safety.input("Bearer test-sensitive-value") }
    }

    @Test fun `unknown aliases links and raw identifiers never pass output`() {
        listOf(
            "{{p_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}}",
            "https://example.invalid/steal",
            "<img src=x>",
            "CCCD 123456789012",
        ).forEach { unsafe ->
            assertThrows(ChatFailure::class.java) { safety.validate(unsafe, emptyList()) }
        }
    }

    @Test fun `hydration requires current permission and escapes only markdown in database values`() {
        val binding = PrivateBinding("{{p_abcdef}}", "<b>Lê (Anh)</b> & *Co*", "staff.account.read")
        assertFalse(safety.hydrate(binding.alias, listOf(binding)) { false }.contains("Anh"))
        // Rendered as React text, never HTML: no entities, and the parenthesis is escaped instead of becoming "$1".
        assertEquals("<b>Lê \\(Anh\\)</b> & \\*Co\\*", safety.hydrate(binding.alias, listOf(binding)) { true })
    }

    @Test fun `projected money is allowed but numeric identity strings stay blocked`() {
        safety.egress("""{"revenue":1234567890,"as_of":"2026-10-26T16:25:30Z"}""", emptyList(), projectedTool = true)
        assertThrows(ChatFailure::class.java) { safety.egress("""{"identity":"123456789012"}""", emptyList(), projectedTool = true) }
        safety.validate("Doanh thu 1234567890 đ.", emptyList(), setOf("1234567890"))
        assertThrows(ChatFailure::class.java) { safety.validate("CCCD 123456789012", emptyList(), setOf("1234567890")) }
    }

    @Test fun `bare display tokens normalize only against conversation owned bindings`() {
        val binding = PrivateBinding("{{p_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}}", "Example", "staff.account.read")
        val normalized = safety.canonicalizeAliases("`p_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`", listOf(binding))
        assertEquals(binding.alias, normalized)
        assertEquals(binding.alias, safety.canonicalizeAliases(binding.alias, listOf(binding)))
        assertThrows(ChatFailure::class.java) { safety.canonicalizeAliases("p_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", listOf(binding)) }
    }

    @Test fun `ciphertext is randomized and cannot move between tenants or fields`() {
        val cipher = ChatCipher(Base64.getEncoder().encodeToString(ByteArray(32) { 7 }))
        val a = cipher.seal("private-name", "hotel-a/content/1")
        val b = cipher.seal("private-name", "hotel-a/content/1")
        assertFalse(a.contentEquals(b))
        assertEquals("private-name", cipher.open(a, "hotel-a/content/1"))
        assertThrows(Exception::class.java) { cipher.open(a, "hotel-b/content/1") }
        assertThrows(Exception::class.java) { cipher.open(a, "hotel-a/safe/1") }
        a[a.lastIndex] = (a.last().toInt() xor 1).toByte()
        assertThrows(Exception::class.java) { cipher.open(a, "hotel-a/content/1") }
    }
}
