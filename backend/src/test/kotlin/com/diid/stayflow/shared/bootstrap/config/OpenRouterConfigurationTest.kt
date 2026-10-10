package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterClient
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import org.springframework.core.env.PropertiesPropertySource
import java.io.File
import java.util.Properties

@Tag("integration")
class OpenRouterConfigurationTest {
    private fun context() =
        ApplicationContextRunner()
            .withInitializer { context ->
                val properties =
                    Properties().apply {
                        // Test resources have a different application.properties; verify the production env mapping.
                        File("src/main/resources/application.properties").inputStream().use { load(it) }
                    }
                context.environment.propertySources.addLast(PropertiesPropertySource("application-defaults", properties))
            }.withBean(ObjectMapper::class.java)
            .withUserConfiguration(OpenRouterConfiguration::class.java)

    @Test fun `disabled features need no provider credentials`() {
        context().run {
            assertFalse(it.containsBean("openRouterClient"))
            assertNull(it.startupFailure)
        }
    }

    @Test fun `one common key configures either or both features and old key names do not substitute`() {
        for (flags in listOf(
            arrayOf("CHATBOT_ENABLED=true"),
            arrayOf("PMS_AUTOMATION_ENABLED=true"),
            arrayOf("CHATBOT_ENABLED=true", "PMS_AUTOMATION_ENABLED=true"),
        )) {
            context().withPropertyValues(*flags, "OPENROUTER_API_KEY=fixture-only").run {
                assertNull(it.startupFailure)
                assertEquals(1, it.getBeansOfType(OpenRouterClient::class.java).size)
            }
        }
        context().withPropertyValues("CHATBOT_ENABLED=true", "CHATBOT_API_KEY=legacy-only").run {
            assertNotNull(it.startupFailure)
        }
    }
}
