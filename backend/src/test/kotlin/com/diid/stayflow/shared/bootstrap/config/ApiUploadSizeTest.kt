package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.shared.testing.GuestDeviceCookieTestAdapters
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.springframework.boot.autoconfigure.ImportAutoConfiguration
import org.springframework.boot.http.converter.autoconfigure.HttpMessageConvertersAutoConfiguration
import org.springframework.boot.jackson2.autoconfigure.Jackson2AutoConfiguration
import org.springframework.boot.security.autoconfigure.SecurityAutoConfiguration
import org.springframework.boot.security.autoconfigure.web.servlet.SecurityFilterAutoConfiguration
import org.springframework.boot.servlet.autoconfigure.MultipartAutoConfiguration
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.boot.tomcat.autoconfigure.servlet.TomcatServletWebServerAutoConfiguration
import org.springframework.boot.webmvc.autoconfigure.DispatcherServletAutoConfiguration
import org.springframework.boot.webmvc.autoconfigure.WebMvcAutoConfiguration
import org.springframework.boot.webmvc.autoconfigure.error.ErrorMvcAutoConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Import
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.multipart.MaxUploadSizeExceededException
import org.springframework.web.multipart.MultipartFile
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

/**
 * An upload over the multipart limits, parsed by a real Tomcat: 413 with the shared envelope instead of the 401 an
 * anonymous error forward used to give or a bare servlet error, and the owning context's code where it has one.
 */
@Tag("integration")
@SpringBootTest(
    classes = [ApiUploadSizeTest.Application::class],
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = [
        "spring.servlet.multipart.max-file-size=$FILE_LIMIT",
        "spring.servlet.multipart.max-request-size=$REQUEST_LIMIT",
    ],
)
class ApiUploadSizeTest {
    @LocalServerPort
    private var port = 0

    private val http = HttpClient.newHttpClient()
    private val json = jacksonObjectMapper()

    @Test fun `one part over the file limit is 413 PAYLOAD_TOO_LARGE with that limit`() {
        val response = upload("/api/booking/probe/upload", listOf(ByteArray(FILE_LIMIT + 1)))

        assertEquals(413, response.statusCode())
        val body = json.readTree(response.body())
        assertEquals("PAYLOAD_TOO_LARGE", body["code"].asText())
        assertEquals(FILE_LIMIT.toLong(), body["params"]["maxBytes"].asLong())
        assertFalse(body["message"].asText().isBlank())
    }

    @Test fun `parts within the file limit but over the request limit report the request limit`() {
        val response = upload("/api/booking/probe/upload", List(5) { ByteArray(FILE_LIMIT - 100) })

        assertEquals(413, response.statusCode())
        val body = json.readTree(response.body())
        assertEquals("PAYLOAD_TOO_LARGE", body["code"].asText())
        assertEquals(REQUEST_LIMIT.toLong(), body["params"]["maxBytes"].asLong())
    }

    @Test fun `a context that owns an upload code answers with it`() {
        val response = upload("/api/task/probe/upload", listOf(ByteArray(FILE_LIMIT + 1)))

        assertEquals(413, response.statusCode())
        assertEquals("TASK_MEDIA_TOO_LARGE", json.readTree(response.body())["code"].asText())
    }

    @Test fun `an upload within the limits reaches the controller`() {
        val response = upload("/api/booking/probe/upload", listOf(ByteArray(FILE_LIMIT - 100)))

        assertEquals(200, response.statusCode())
        assertEquals("1", response.body())
    }

    @Test fun `an anonymous oversized upload is still 401`() {
        val response = upload("/api/booking/probe/upload", listOf(ByteArray(FILE_LIMIT + 1)), token = null)

        assertEquals(401, response.statusCode())
        assertEquals("AUTHENTICATION_FAILED", json.readTree(response.body())["code"].asText())
    }

    private fun upload(
        path: String,
        files: List<ByteArray>,
        token: String? = VALID_TOKEN,
    ): HttpResponse<String> {
        val boundary = "stayflow-upload-size-test"
        val body =
            buildList {
                add("--$boundary\r\nContent-Disposition: form-data; name=\"purpose\"\r\n\r\nPROOF\r\n".toByteArray())
                for ((index, file) in files.withIndex()) {
                    add(
                        (
                            "--$boundary\r\nContent-Disposition: form-data; name=\"files\"; filename=\"photo-$index.jpg\"\r\n" +
                                "Content-Type: image/jpeg\r\n\r\n"
                        ).toByteArray(),
                    )
                    add(file)
                    add("\r\n".toByteArray())
                }
                add("--$boundary--\r\n".toByteArray())
            }.reduce(ByteArray::plus)
        val request =
            HttpRequest
                .newBuilder(URI.create("http://127.0.0.1:$port$path"))
                .header("Content-Type", "multipart/form-data; boundary=$boundary")
                .apply { if (token != null) header("Authorization", "Bearer $token") }
                .POST(HttpRequest.BodyPublishers.ofByteArray(body))
                .build()
        return http.send(request, HttpResponse.BodyHandlers.ofString())
    }

    /**
     * A plain configuration, not a `@SpringBootConfiguration`, so the slice tests of this package never boot it; being
     * nested in a test class keeps it out of the application's component scan.
     */
    @Configuration(proxyBeanMethods = false)
    @ImportAutoConfiguration(
        TomcatServletWebServerAutoConfiguration::class,
        DispatcherServletAutoConfiguration::class,
        WebMvcAutoConfiguration::class,
        MultipartAutoConfiguration::class,
        HttpMessageConvertersAutoConfiguration::class,
        Jackson2AutoConfiguration::class,
        ErrorMvcAutoConfiguration::class,
        SecurityAutoConfiguration::class,
        SecurityFilterAutoConfiguration::class,
    )
    @Import(
        ApiSecurityConfiguration::class,
        GuestDeviceCookieTestAdapters::class,
        ApiFallbackExceptionHandler::class,
        GenericUpload::class,
        ContextUpload::class,
        ContextUploadExceptionHandler::class,
    )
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

    /** A route whose context has no upload code: the fallback answers. */
    @RestController
    class GenericUpload {
        @PostMapping("/api/booking/probe/upload")
        fun upload(
            @RequestParam purpose: String,
            @RequestPart files: List<MultipartFile>,
        ) = files.size.toString()
    }

    /** Stands in for Task: its scoped handler owns `TASK_MEDIA_TOO_LARGE`. */
    @RestController
    class ContextUpload {
        @PostMapping("/api/task/probe/upload")
        fun upload(
            @RequestParam purpose: String,
            @RequestPart files: List<MultipartFile>,
        ) = files.size.toString()
    }

    @Order(Ordered.LOWEST_PRECEDENCE - 1)
    @RestControllerAdvice(assignableTypes = [ContextUpload::class])
    class ContextUploadExceptionHandler {
        @ExceptionHandler(MaxUploadSizeExceededException::class)
        fun tooLarge() = ResponseEntity.status(413).body(ApiFailureResponse("TASK_MEDIA_TOO_LARGE", "Media exceeds configured size limit"))
    }
}

private const val VALID_TOKEN = "valid-token"
private const val FILE_LIMIT = 1024
private const val REQUEST_LIMIT = 4096
