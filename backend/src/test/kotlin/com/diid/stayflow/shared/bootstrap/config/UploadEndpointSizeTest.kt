package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.query.AuthenticateAccessQuery
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.communication.adapter.inbound.web.CommunicationController
import com.diid.stayflow.communication.adapter.inbound.web.CommunicationExceptionHandler
import com.diid.stayflow.communication.adapter.inbound.web.mapper.CommunicationWebMapper
import com.diid.stayflow.communication.adapter.outbound.media.FilesystemMessageMediaStorage
import com.diid.stayflow.communication.application.command.CommunicationActorInput
import com.diid.stayflow.communication.application.port.inbound.ArchiveChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.CreateChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.EditMessageUseCase
import com.diid.stayflow.communication.application.port.inbound.ListChannelsUseCase
import com.diid.stayflow.communication.application.port.inbound.ListMessagesUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadMessageMediaUseCase
import com.diid.stayflow.communication.application.port.inbound.SendMessageUseCase
import com.diid.stayflow.communication.application.port.inbound.UpdateChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import com.diid.stayflow.communication.application.service.CommunicationBoundary
import com.diid.stayflow.communication.domain.service.MessageMediaPolicy
import com.diid.stayflow.shared.testing.GuestDeviceCookieTestAdapters
import com.diid.stayflow.support.adapter.inbound.web.SupportAttachmentController
import com.diid.stayflow.support.adapter.inbound.web.exception.SupportExceptionHandler
import com.diid.stayflow.support.adapter.inbound.web.mapper.SupportAttachmentWebMapper
import com.diid.stayflow.support.adapter.outbound.media.FilesystemSupportMediaStorage
import com.diid.stayflow.support.application.command.UploadSupportAttachmentsCommand
import com.diid.stayflow.support.application.port.inbound.DownloadSupportAttachmentUseCase
import com.diid.stayflow.support.application.port.inbound.ListSupportAttachmentsUseCase
import com.diid.stayflow.support.application.port.inbound.UploadSupportAttachmentsUseCase
import com.diid.stayflow.support.application.result.SupportAttachmentResult
import com.diid.stayflow.support.domain.service.SupportMediaPolicy
import com.diid.stayflow.task.adapter.inbound.web.TaskController
import com.diid.stayflow.task.adapter.inbound.web.exception.TaskExceptionHandler
import com.diid.stayflow.task.adapter.outbound.media.FilesystemTaskMediaStorage
import com.diid.stayflow.task.application.port.inbound.AssignTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CancelTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ChangeTaskDeferralUseCase
import com.diid.stayflow.task.application.port.inbound.ClaimTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CloseGuestRequestUseCase
import com.diid.stayflow.task.application.port.inbound.CompleteTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CreateTaskUseCase
import com.diid.stayflow.task.application.port.inbound.DeleteInternalTaskUseCase
import com.diid.stayflow.task.application.port.inbound.DownloadTaskAttachmentUseCase
import com.diid.stayflow.task.application.port.inbound.EditInternalTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ListEligibleTaskStaffUseCase
import com.diid.stayflow.task.application.port.inbound.ListTaskActivitiesUseCase
import com.diid.stayflow.task.application.port.inbound.ListTaskAttachmentsUseCase
import com.diid.stayflow.task.application.port.inbound.ListTasksUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskAttachmentUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskOfferUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ReassignTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ReleaseHeldTasksUseCase
import com.diid.stayflow.task.application.port.inbound.ReleaseTaskUseCase
import com.diid.stayflow.task.application.port.inbound.SeeTaskCompletionUseCase
import com.diid.stayflow.task.application.port.inbound.UploadTaskAttachmentUseCase
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind
import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.service.TaskMediaPolicy
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.springframework.beans.factory.DisposableBean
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
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files

/**
 * Every real upload endpoint (Task attachment and edit, Support attachments, Communication message) answers a file that
 * is too large with 413 and its context's `*_MEDIA_TOO_LARGE` code, both when the body exceeds the server multipart
 * limit, parsed by a real Tomcat, and when the context's own size check rejects it.
 */
@Tag("integration")
@SpringBootTest(
    classes = [UploadEndpointSizeTest.Application::class],
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = [
        "spring.servlet.multipart.max-file-size=$SERVER_FILE_LIMIT",
        "spring.servlet.multipart.max-request-size=$SERVER_REQUEST_LIMIT",
        "spring.servlet.multipart.resolve-lazily=true",
    ],
)
class UploadEndpointSizeTest {
    @LocalServerPort
    private var port = 0

    private val http = HttpClient.newHttpClient()
    private val json = jacksonObjectMapper()

    @Test fun `a task attachment over the server limit or the task limit is 413 TASK_MEDIA_TOO_LARGE`() {
        val path = "/api/task/accommodations/hotel-1/tasks/task-1/attachments"
        val overServer = upload(path, listOf(field("purpose", "evidence"), file("file", SERVER_FILE_LIMIT + 1)))
        assertTooLarge(overServer, "TASK_MEDIA_TOO_LARGE", null)

        val overTask = upload(path, listOf(field("purpose", "evidence"), file("file", CONTEXT_LIMIT + 1)))
        assertTooLarge(overTask, "TASK_MEDIA_TOO_LARGE", CONTEXT_LIMIT.toLong())
    }

    @Test fun `a task edit with a file over the server limit or the task limit is 413 TASK_MEDIA_TOO_LARGE`() {
        val fields = listOf(field("content", "Fix the lamp"), field("expectedUpdatedAt", "2026-10-04T00:00:00Z"))
        val overServer = upload("/api/task/accommodations/hotel-1/tasks/task-1", fields + file("files", SERVER_FILE_LIMIT + 1), "PUT")
        assertTooLarge(overServer, "TASK_MEDIA_TOO_LARGE", null)

        val overTask = upload("/api/task/accommodations/hotel-1/tasks/task-1", fields + file("files", CONTEXT_LIMIT + 1), "PUT")
        assertTooLarge(overTask, "TASK_MEDIA_TOO_LARGE", CONTEXT_LIMIT.toLong())
    }

    @Test fun `a support attachment over the server limit or the support limit is 413 SUPPORT_MEDIA_TOO_LARGE`() {
        val path = "/api/support/accommodations/hotel-1/tickets/ticket-1/attachments"
        val overServer = upload(path, listOf(file("files", SERVER_FILE_LIMIT + 1)))
        assertTooLarge(overServer, "SUPPORT_MEDIA_TOO_LARGE", SupportMediaPolicy.MAX_BYTES)

        val overSupport = upload(path, listOf(file("files", SupportMediaPolicy.MAX_BYTES.toInt() + 1)))
        assertTooLarge(overSupport, "SUPPORT_MEDIA_TOO_LARGE", SupportMediaPolicy.MAX_BYTES)
    }

    @Test fun `a chat message over the server limit or the communication limit is 413 COMMUNICATION_MEDIA_TOO_LARGE`() {
        val path = "/api/communication/accommodations/hotel-1/channels/channel-1/messages"
        val message = part("message", "application/json", """{"clientMessageId":"client-1","body":"Photo"}""".toByteArray())
        // The JSON part is read through Spring's part headers, which wrapped Tomcat's size failure in a plain
        // MultipartException that used to fall through to 500 INTERNAL_ERROR.
        val overServer = upload(path, listOf(message, file("files", SERVER_FILE_LIMIT + 1)))
        assertTooLarge(overServer, "COMMUNICATION_MEDIA_TOO_LARGE", MessageMediaPolicy.MAX_ATTACHMENT_BYTES)

        val overCommunication = upload(path, listOf(message, file("files", CONTEXT_LIMIT + 1)))
        assertTooLarge(overCommunication, "COMMUNICATION_MEDIA_TOO_LARGE", CONTEXT_LIMIT.toLong())
    }

    private fun assertTooLarge(
        response: HttpResponse<String>,
        code: String,
        maxBytes: Long?,
    ) {
        assertEquals(413, response.statusCode(), response.body())
        val body = json.readTree(response.body())
        assertEquals(code, body["code"].asText())
        assertEquals(maxBytes, body["params"]?.get("maxBytes")?.let(JsonNode::asLong))
    }

    private fun field(
        name: String,
        value: String,
    ) = "Content-Disposition: form-data; name=\"$name\"\r\n\r\n".toByteArray() + value.toByteArray()

    private fun file(
        name: String,
        size: Int,
    ) = part(name, "image/png", ByteArray(size), "photo.png")

    private fun part(
        name: String,
        type: String,
        content: ByteArray,
        filename: String? = null,
    ): ByteArray {
        val disposition = "form-data; name=\"$name\"" + (filename?.let { "; filename=\"$it\"" } ?: "")
        return "Content-Disposition: $disposition\r\nContent-Type: $type\r\n\r\n".toByteArray() + content
    }

    private fun upload(
        path: String,
        parts: List<ByteArray>,
        method: String = "POST",
    ): HttpResponse<String> {
        val boundary = "stayflow-upload-endpoint-test"
        val body =
            parts
                .flatMap { listOf("--$boundary\r\n".toByteArray(), it, "\r\n".toByteArray()) }
                .plus("--$boundary--\r\n".toByteArray())
                .reduce(ByteArray::plus)
        val request =
            HttpRequest
                .newBuilder(URI.create("http://127.0.0.1:$port$path"))
                .header("Content-Type", "multipart/form-data; boundary=$boundary")
                .header("Authorization", "Bearer $VALID_TOKEN")
                .method(method, HttpRequest.BodyPublishers.ofByteArray(body))
                .build()
        return http.send(request, HttpResponse.BodyHandlers.ofString())
    }

    /**
     * The real controllers and context handlers. The upload use cases store through the real filesystem adapters, which
     * own the size checks; Task and Communication take a small configured limit so a test body stays under the server's.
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
        TaskExceptionHandler::class,
        SupportExceptionHandler::class,
        CommunicationExceptionHandler::class,
    )
    class Application : DisposableBean {
        private val storage = Files.createTempDirectory("stayflow-upload-size")

        @Bean
        fun authenticateAccess() =
            object : AuthenticateAccessUseCase {
                override fun execute(query: AuthenticateAccessQuery): AuthenticatedIdentityResult {
                    if (query.accessToken != VALID_TOKEN) throw IdentityAuthenticationException()
                    return AuthenticatedIdentityResult("STAFF", "staff-1", "acc-1", null, emptySet(), emptySet())
                }
            }

        @Bean
        fun taskController(): TaskController {
            val media = FilesystemTaskMediaStorage(storage.resolve("task"), CONTEXT_LIMIT.toLong(), CONTEXT_LIMIT.toLong())
            val upload = UploadTaskAttachmentUseCase { taskCall { media.store(it.input, TaskMediaPolicy.accept(it.mediaType)) } }
            val edit =
                EditInternalTaskUseCase { command ->
                    taskCall { command.files.forEach { media.store(it.input, TaskMediaPolicy.accept(it.mediaType)) } }
                }
            return TaskController(
                edit,
                mock(DeleteInternalTaskUseCase::class.java),
                mock(ReadTaskAttachmentUseCase::class.java),
                mock(CreateTaskUseCase::class.java),
                mock(ClaimTaskUseCase::class.java),
                mock(AssignTaskUseCase::class.java),
                mock(CancelTaskUseCase::class.java),
                mock(SeeTaskCompletionUseCase::class.java),
                mock(CompleteTaskUseCase::class.java),
                mock(ReadTaskUseCase::class.java),
                mock(ReadTaskOfferUseCase::class.java),
                mock(ListTasksUseCase::class.java),
                mock(ListEligibleTaskStaffUseCase::class.java),
                mock(ListTaskActivitiesUseCase::class.java),
                upload,
                mock(ListTaskAttachmentsUseCase::class.java),
                mock(DownloadTaskAttachmentUseCase::class.java),
                mock(ReleaseTaskUseCase::class.java),
                mock(ReassignTaskUseCase::class.java),
                mock(ReleaseHeldTasksUseCase::class.java),
                mock(CloseGuestRequestUseCase::class.java),
                mock(ChangeTaskDeferralUseCase::class.java),
            )
        }

        @Bean
        fun supportAttachmentController(): SupportAttachmentController {
            val media = FilesystemSupportMediaStorage(storage.resolve("support"))
            val upload =
                object : UploadSupportAttachmentsUseCase {
                    override fun execute(input: UploadSupportAttachmentsCommand): List<SupportAttachmentResult> {
                        input.files.forEach { media.store(it.input, it.contentType) }
                        error("The size check must reject the upload")
                    }
                }
            return SupportAttachmentController(
                upload,
                mock(ListSupportAttachmentsUseCase::class.java),
                mock(DownloadSupportAttachmentUseCase::class.java),
                SupportAttachmentWebMapper(),
            )
        }

        @Bean
        fun communicationController(): CommunicationController {
            val media = FilesystemMessageMediaStorage(storage.resolve("communication"), CONTEXT_LIMIT.toLong())
            val send =
                SendMessageUseCase { command ->
                    CommunicationBoundary().execute {
                        command.attachments.forEach { media.store(it.content, it.mediaType, it.originalFilename) }
                        error("The size check must reject the upload")
                    }
                }
            val identity =
                object : CommunicationIdentity {
                    override fun current() = CommunicationActorInput("STAFF", "staff-1", "hotel-1")

                    override fun authenticate(token: String) = current()
                }
            return CommunicationController(
                identity,
                mock(CreateChannelUseCase::class.java),
                mock(UpdateChannelUseCase::class.java),
                mock(ArchiveChannelUseCase::class.java),
                mock(ReadChannelUseCase::class.java),
                mock(ListChannelsUseCase::class.java),
                send,
                mock(EditMessageUseCase::class.java),
                mock(ListMessagesUseCase::class.java),
                mock(ReadMessageMediaUseCase::class.java),
                CommunicationWebMapper(),
            )
        }

        override fun destroy() {
            storage.toFile().deleteRecursively()
        }

        /** What the Task application boundary does with a domain failure. */
        private fun taskCall(block: () -> Unit): Nothing {
            try {
                block()
            } catch (failure: TaskFailure) {
                throw TaskOperationException(
                    failure.code,
                    TaskOperationFailureKind.valueOf(failure.kind.name),
                    failure.message!!,
                    failure.params,
                )
            }
            error("The size check must reject the upload")
        }
    }
}

private const val VALID_TOKEN = "valid-token"
private const val CONTEXT_LIMIT = 2048

/** Above Support's own 10 MB limit, so that limit is reachable below the server's. */
private const val SERVER_FILE_LIMIT = 11 * 1024 * 1024
private const val SERVER_REQUEST_LIMIT = 4 * SERVER_FILE_LIMIT
