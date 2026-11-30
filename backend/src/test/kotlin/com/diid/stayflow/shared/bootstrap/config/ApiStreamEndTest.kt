package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.shared.testing.GuestDeviceCookieTestAdapters
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.autoconfigure.ImportAutoConfiguration
import org.springframework.boot.http.converter.autoconfigure.HttpMessageConvertersAutoConfiguration
import org.springframework.boot.jackson2.autoconfigure.Jackson2AutoConfiguration
import org.springframework.boot.security.autoconfigure.SecurityAutoConfiguration
import org.springframework.boot.security.autoconfigure.web.servlet.SecurityFilterAutoConfiguration
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.boot.tomcat.autoconfigure.servlet.TomcatServletWebServerAutoConfiguration
import org.springframework.boot.webmvc.autoconfigure.DispatcherServletAutoConfiguration
import org.springframework.boot.webmvc.autoconfigure.WebMvcAutoConfiguration
import org.springframework.boot.webmvc.autoconfigure.error.ErrorMvcAutoConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter
import java.net.Socket
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * How a stream response ends, served by a real Tomcat behind the real security chain (MockMvc has no committed response
 * and no container error page). Once a stream has sent its first event the response is committed; a failure that then
 * escapes the servlet is answered by Tomcat's error page, which Tomcat dispatches as an INCLUDE (it cannot forward over
 * committed output). That dispatch has no Bearer principal, so it used to be denied and logged as
 * `AuthorizationDeniedException` / "response is already committed" on top of the real failure.
 */
@Tag("integration")
@ExtendWith(OutputCaptureExtension::class)
@SpringBootTest(classes = [ApiStreamEndTest.Application::class], webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ApiStreamEndTest {
    @LocalServerPort
    private var port = 0

    @Test fun `a stream that times out ends cleanly`(output: CapturedOutput) {
        val logged = logsDuring(output) { assertEnds("timeout") }

        assertNoSecurityDenial(logged)
        assertFalse(logged.contains(" ERROR "), logged)
    }

    @Test fun `a stream the server completes ends cleanly`(output: CapturedOutput) {
        val logged = logsDuring(output) { assertEnds("complete") }

        assertNoSecurityDenial(logged)
        assertFalse(logged.contains(" ERROR "), logged)
    }

    @Test fun `a client that aborts mid-stream leaves no error`(output: CapturedOutput) {
        val logged =
            logsDuring(output) {
                Socket("127.0.0.1", port).use { socket ->
                    open(socket, "complete-late")
                    socket.getInputStream().read()
                    socket.setSoLinger(true, 0)
                }
                Thread.sleep(SETTLE_MILLIS)
            }

        assertNoSecurityDenial(logged)
        assertFalse(logged.contains(" ERROR "), logged)
    }

    @Test fun `a failure that escapes a committed stream is logged as itself, not as an access denial`(output: CapturedOutput) {
        val logged = logsDuring(output) { assertEnds("fail") }

        assertTrue(logged.contains("java.lang.IllegalStateException: stream failed"), logged)
        assertNoSecurityDenial(logged)
    }

    @Test fun `an anonymous caller is still denied the stream`() {
        Socket("127.0.0.1", port).use { socket ->
            open(socket, "complete", token = null)
            val response = socket.getInputStream().readAllBytes().decodeToString()
            assertEquals(
                "HTTP/1.1 401",
                response
                    .lineSequence()
                    .first()
                    .substringBeforeLast(' ')
                    .trim(),
                response,
            )
        }
    }

    private fun assertNoSecurityDenial(logged: String) {
        assertFalse(logged.contains("AuthorizationDeniedException"), logged)
        assertFalse(logged.contains("response is already committed"), logged)
    }

    private fun assertEnds(mode: String) {
        Socket("127.0.0.1", port).use { socket ->
            open(socket, mode)
            val response = socket.getInputStream().readAllBytes().decodeToString()
            assertEquals("HTTP/1.1 200", response.lineSequence().first().trim(), response)
        }
        Thread.sleep(SETTLE_MILLIS)
    }

    /** Only what the server logged while [action] ran: the extension keeps the output of the whole class. */
    private fun logsDuring(
        output: CapturedOutput,
        action: () -> Unit,
    ): String {
        val before = output.all.length
        action()
        return output.all.substring(before)
    }

    private fun open(
        socket: Socket,
        mode: String,
        token: String? = VALID_TOKEN,
    ) {
        socket.soTimeout = READ_TIMEOUT_MILLIS
        val authorization = if (token == null) "" else "Authorization: Bearer $token\r\n"
        socket
            .getOutputStream()
            .write(
                (
                    "GET /api/notification/accommodations/$mode/stream HTTP/1.1\r\nHost: 127.0.0.1:$port\r\n" +
                        "${authorization}Connection: close\r\nAccept: text/event-stream\r\n\r\n"
                ).toByteArray(),
            )
        socket.getOutputStream().flush()
    }

    @Configuration(proxyBeanMethods = false)
    @ImportAutoConfiguration(
        TomcatServletWebServerAutoConfiguration::class,
        DispatcherServletAutoConfiguration::class,
        WebMvcAutoConfiguration::class,
        HttpMessageConvertersAutoConfiguration::class,
        Jackson2AutoConfiguration::class,
        ErrorMvcAutoConfiguration::class,
        SecurityAutoConfiguration::class,
        SecurityFilterAutoConfiguration::class,
    )
    @Import(ApiSecurityConfiguration::class, GuestDeviceCookieTestAdapters::class, ApiFallbackExceptionHandler::class, Streams::class)
    class Application {
        @Bean
        fun authenticateAccess() =
            object : AuthenticateAccessUseCase {
                override fun execute(query: AuthenticateAccessQuery): AuthenticatedIdentityResult {
                    if (query.accessToken != VALID_TOKEN) throw IdentityAuthenticationException()
                    return AuthenticatedIdentityResult("STAFF", "staff-1", "acc-1", null, emptySet(), emptySet())
                }
            }
    }

    /** A stream like the notification ones: the first event commits the response, the rest depends on [mode]. */
    @RestController
    class Streams {
        private val scheduler = Executors.newSingleThreadScheduledExecutor()

        @GetMapping("/api/notification/accommodations/{mode}/stream", produces = [MediaType.TEXT_EVENT_STREAM_VALUE])
        fun stream(
            @PathVariable mode: String,
        ): SseEmitter {
            val emitter = SseEmitter(if (mode == "timeout") SHORT_TIMEOUT_MILLIS else LONG_TIMEOUT_MILLIS)
            emitter.send(SseEmitter.event().name("resync").data("first"))
            when (mode) {
                "complete" -> {
                    scheduler.schedule({ emitter.complete() }, EVENT_DELAY_MILLIS, TimeUnit.MILLISECONDS)
                }

                "complete-late" -> {
                    scheduler.schedule({ emitter.complete() }, LATE_COMPLETE_MILLIS, TimeUnit.MILLISECONDS)
                }

                "fail" -> {
                    scheduler.schedule(
                        { emitter.completeWithError(IllegalStateException("stream failed")) },
                        EVENT_DELAY_MILLIS,
                        TimeUnit.MILLISECONDS,
                    )
                }
            }
            return emitter
        }
    }

    private companion object {
        const val VALID_TOKEN = "valid-token"
        const val SHORT_TIMEOUT_MILLIS = 500L
        const val LONG_TIMEOUT_MILLIS = 60_000L
        const val EVENT_DELAY_MILLIS = 300L
        const val LATE_COMPLETE_MILLIS = 800L
        const val SETTLE_MILLIS = 1_200L
        const val READ_TIMEOUT_MILLIS = 10_000
    }
}
