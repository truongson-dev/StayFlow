package com.diid.stayflow.task

import com.diid.stayflow.task.adapter.inbound.web.request.TaskDeferralRequest
import com.fasterxml.jackson.databind.JsonMappingException
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class TaskDeferralRequestTest {
    private val mapper = jacksonObjectMapper().findAndRegisterModules()

    @Test fun `omitting until cannot silently resume a paused task`() {
        assertThrows<JsonMappingException> {
            mapper.readValue("""{"expectedUpdatedAt":"2026-10-12T03:00:00Z","reason":"Guest ready"}""", TaskDeferralRequest::class.java)
        }
        val explicit =
            mapper.readValue(
                """{"until":null,"expectedUpdatedAt":"2026-10-12T03:00:00Z","reason":"Guest ready"}""",
                TaskDeferralRequest::class.java,
            )
        assertNull(explicit.until)
    }
}
