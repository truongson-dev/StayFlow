package com.diid.stayflow.chatbot

import com.diid.stayflow.chatbot.adapter.outbound.llm.SpringAiPromptRenderer
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class SpringAiPromptRendererTest {
    private val template = "{\"message\":\"a\\n\"} {{101}}\n- Tên: <name>\n<if(address)>- Địa chỉ: <address><endif>\nend"

    @Test fun `braces stay literal and a false value leaves its line out`() {
        assertEquals(
            "{\"message\":\"a\\n\"} {{101}}\n- Tên: A\n- Địa chỉ: B\nend",
            SpringAiPromptRenderer.render(template, mapOf("name" to "A", "address" to "B")),
        )
        assertEquals(
            "{\"message\":\"a\\n\"} {{101}}\n- Tên: A\nend",
            SpringAiPromptRenderer.render(
                template,
                mapOf(
                    "name" to "A",
                    "address" to false,
                ),
            ),
        )
    }

    @Test fun `a placeholder without a value fails`() {
        assertThrows(IllegalStateException::class.java) { SpringAiPromptRenderer.render(template, mapOf("name" to "A")) }
    }
}
