package com.diid.stayflow.shared.bootstrap.config

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springdoc.core.configuration.SpringDocConfiguration
import org.springdoc.core.properties.SpringDocConfigProperties
import org.springdoc.core.properties.SwaggerUiConfigProperties
import org.springdoc.core.properties.SwaggerUiOAuthProperties
import org.springdoc.webmvc.api.OpenApiWebMvcResource
import org.springdoc.webmvc.core.configuration.SpringDocWebMvcConfiguration
import org.springdoc.webmvc.ui.SwaggerConfig
import org.springdoc.webmvc.ui.SwaggerWelcomeWebMvc
import org.springframework.boot.autoconfigure.AutoConfigurations
import org.springframework.boot.http.converter.autoconfigure.HttpMessageConvertersAutoConfiguration
import org.springframework.boot.jackson2.autoconfigure.Jackson2AutoConfiguration
import org.springframework.boot.test.context.runner.WebApplicationContextRunner
import org.springframework.boot.webmvc.autoconfigure.WebMvcAutoConfiguration
import org.springframework.core.env.StandardEnvironment
import org.springframework.core.env.SystemEnvironmentPropertySource

/**
 * Swagger UI and the OpenAPI document are a development aid; the production Compose files switch them off with the
 * environment variables below (`infrastructure/deployment/production`, pinned by its unit tests). This proves that those
 * exact variables remove both endpoints, and that nothing else is needed to keep them.
 */
class ApiDocumentationSwitchTest {
    private val springdoc =
        arrayOf(
            SpringDocConfiguration::class.java,
            SpringDocConfigProperties::class.java,
            SpringDocWebMvcConfiguration::class.java,
            SwaggerConfig::class.java,
            SwaggerUiConfigProperties::class.java,
            SwaggerUiOAuthProperties::class.java,
        )

    private val runner =
        WebApplicationContextRunner().withConfiguration(
            AutoConfigurations.of(
                WebMvcAutoConfiguration::class.java,
                HttpMessageConvertersAutoConfiguration::class.java,
                Jackson2AutoConfiguration::class.java,
                *springdoc,
            ),
        )

    @Test fun `springdoc serves both endpoints unless it is switched off`() {
        runner.run { context ->
            assertEquals(1, context.getBeansOfType(OpenApiWebMvcResource::class.java).size)
            assertEquals(1, context.getBeansOfType(SwaggerWelcomeWebMvc::class.java).size)
        }
    }

    @Test fun `the production variables remove the OpenAPI document and Swagger UI`() {
        runner
            .withInitializer { context ->
                // Only the OS environment carries these in a container, so they must work under relaxed env binding.
                context.environment.propertySources.addFirst(
                    SystemEnvironmentPropertySource(
                        StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME,
                        mapOf(
                            "SPRINGDOC_API_DOCS_ENABLED" to "false",
                            "SPRINGDOC_SWAGGER_UI_ENABLED" to "false",
                        ),
                    ),
                )
            }.run { context ->
                assertEquals(0, context.getBeansOfType(OpenApiWebMvcResource::class.java).size)
                assertEquals(0, context.getBeansOfType(SwaggerWelcomeWebMvc::class.java).size)
            }
    }
}
