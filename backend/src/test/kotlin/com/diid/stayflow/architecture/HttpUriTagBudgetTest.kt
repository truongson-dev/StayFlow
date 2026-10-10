package com.diid.stayflow.architecture

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.support.RootBeanDefinition
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.context.properties.source.ConfigurationPropertySource
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource
import org.springframework.boot.micrometer.metrics.autoconfigure.MetricsProperties
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider
import org.springframework.core.io.ClassPathResource
import org.springframework.core.type.filter.AnnotationTypeFilter
import org.springframework.mock.web.MockServletContext
import org.springframework.stereotype.Controller
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.context.support.GenericWebApplicationContext
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping
import java.util.Properties

/**
 * `http.server.requests` carries one `uri` tag value per route template. Micrometer stops recording new values after
 * `management.metrics.web.server.max-uri-tags` (100 unless set) and logs "Reached the maximum number of 'uri' tags",
 * so every route past the limit silently loses its request count and latency. The limit must stay above the number of
 * routes the controllers declare, with room for the few values that are not routes.
 */
@Tag("architecture")
class HttpUriTagBudgetTest {
    @Test fun `the uri tag limit covers every route the controllers declare`() {
        val routes = routeTemplates().size
        val limit = configuredLimit()

        assertTrue(routes > SPRING_DEFAULT_LIMIT, "the scan must find the controllers' routes, found $routes")
        assertTrue(
            routes + NON_ROUTE_URI_VALUES <= limit,
            "$routes route templates plus $NON_ROUTE_URI_VALUES other uri values do not fit `$LIMIT_KEY=$limit`; " +
                "raise it in management.properties, keeping its comment true",
        )
    }

    @Test fun `the limit is the one Spring Boot reads for the server request tag`() {
        val source: ConfigurationPropertySource = MapConfigurationPropertySource(managementProperties().toMap())
        val bound = Binder(source).bind("management.metrics", MetricsProperties::class.java).get()

        assertEquals(configuredLimit(), bound.web.server.maxUriTags)
        assertTrue(bound.web.server.maxUriTags != SPRING_DEFAULT_LIMIT, "the limit must be set, not left at Spring's default")
    }

    private fun configuredLimit() = managementProperties().getProperty(LIMIT_KEY)?.trim()?.toInt() ?: SPRING_DEFAULT_LIMIT

    private fun managementProperties() =
        Properties().also { properties -> ClassPathResource("management.properties").inputStream.use { properties.load(it) } }

    /** Each distinct path template of the application's own controllers: what Spring reports as the `uri` of a matched request. */
    private fun routeTemplates(): Set<String> {
        val scanner = ClassPathScanningCandidateComponentProvider(false)
        scanner.addIncludeFilter(AnnotationTypeFilter(RestController::class.java))
        scanner.addIncludeFilter(AnnotationTypeFilter(Controller::class.java))
        val controllers =
            scanner
                .findCandidateComponents("com.diid.stayflow")
                .map { Class.forName(it.beanClassName) }
                .filter {
                    it.protectionDomain.codeSource.location.path
                        .endsWith("/classes/") && !it.name.contains("Test")
                }
        GenericWebApplicationContext(MockServletContext()).use { context ->
            controllers.forEachIndexed { index, type ->
                context.registerBeanDefinition("controller$index", RootBeanDefinition(type).also { it.isLazyInit = true })
            }
            context.registerBeanDefinition("mapping", RootBeanDefinition(RequestMappingHandlerMapping::class.java))
            context.refresh()
            return context
                .getBean(RequestMappingHandlerMapping::class.java)
                .handlerMethods.keys
                .flatMap { it.pathPatternsCondition?.patternValues.orEmpty() }
                .toSet()
        }
    }

    private companion object {
        const val LIMIT_KEY = "management.metrics.web.server.max-uri-tags"
        const val SPRING_DEFAULT_LIMIT = 100

        /**
         * Values that are not a controller route: `NOT_FOUND`, `REDIRECTION`, `UNKNOWN`, `root`, the static-resource catch-all pattern,
         * and the actuator paths on the management port. Raw request paths never become a value (probed against the real
         * security chain: unmatched paths report one of these), so this number does not grow with traffic.
         */
        const val NON_ROUTE_URI_VALUES = 10
    }
}
