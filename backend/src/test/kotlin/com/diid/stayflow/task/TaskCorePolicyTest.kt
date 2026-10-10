package com.diid.stayflow.task

import com.diid.stayflow.task.application.command.UploadTaskAttachmentCommand
import com.diid.stayflow.task.application.port.outbound.TaskMediaStorage
import com.diid.stayflow.task.application.port.outbound.TaskStoredMedia
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.service.TaskAccess
import com.diid.stayflow.task.application.service.UploadTaskAttachmentService
import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.port.outbound.TaskAttachmentRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import com.diid.stayflow.task.domain.service.TaskMediaAcceptance
import com.diid.stayflow.task.domain.service.TaskMediaPolicy
import com.diid.stayflow.task.domain.service.TaskSlaPolicy
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.io.InputStream
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class TaskCorePolicyTest {
    private val now = Instant.parse("2026-09-07T12:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)

    private class Work : TaskUnitOfWork {
        private val rollback = mutableListOf<() -> Unit>()

        override fun <T> execute(block: () -> T): T {
            try {
                return block()
            } catch (failure: Exception) {
                rollback.asReversed().forEach { it() }
                throw failure
            } finally {
                rollback.clear()
            }
        }

        override fun afterCommit(block: () -> Unit) = block()

        override fun afterRollback(block: () -> Unit) {
            rollback += block
        }
    }

    @Test fun `default SLA includes exact reminder and escalation boundaries`() {
        val sla = TaskSlaPolicy()
        assertFalse(sla.reminderDue(now, now.plusSeconds(299)))
        assertTrue(sla.reminderDue(now, now.plusSeconds(300)))
        assertTrue(sla.reminderDue(now, now.plusSeconds(599)))
        assertFalse(sla.reminderDue(now, now.plusSeconds(600)))
        assertTrue(sla.escalationDue(now, now.plusSeconds(600)))
    }

    @Test fun `media policy accepts exact business limits independent of filesystem`() {
        for ((type, size) in listOf(
            "image/jpeg" to 10485760L,
            "image/png" to 10485760L,
            "image/webp" to 10485760L,
            "video/mp4" to 52428800L,
            "video/webm" to 52428800L,
            "video/quicktime" to 52428800L,
        )) {
            val accepted = TaskMediaPolicy.accept(type)
            assertDoesNotThrow { TaskMediaPolicy.validateStored(accepted, type, size) }
            assertThrows(TaskFailure::class.java) { TaskMediaPolicy.validateStored(accepted, type, size + 1) }
            assertThrows(TaskFailure::class.java) { TaskMediaPolicy.validateStored(accepted, type, 0) }
        }
        assertEquals("image/png", TaskMediaPolicy.accept(" IMAGE/PNG ; charset=binary").mediaType)
        assertThrows(TaskFailure::class.java) { TaskMediaPolicy.accept("image/svg+xml") }
    }

    @Test fun `application refuses invalid replacement adapter metadata and rolls back its blob`() {
        for ((declared, returned, size) in listOf(
            Triple("image/png", "image/png", 10485761L),
            Triple("video/mp4", "video/mp4", 52428801L),
            Triple("image/png", "image/jpeg", 123L),
            Triple("image/png", "image/png", 0L),
        )) {
            val fake = RecordingStorage(TaskStoredMedia("blob", returned, size))
            val attachments = mock(TaskAttachmentRepository::class.java)
            assertThrows(TaskOperationException::class.java) { upload(fake, attachments).execute(command(declared)) }
            assertEquals(1, fake.stores)
            assertEquals(listOf("blob"), fake.deleted)
            verifyNoInteractions(attachments)
        }
    }

    @Test fun `application rejects unsupported input before invoking replacement storage`() {
        val fake = RecordingStorage(TaskStoredMedia("blob", "image/svg+xml", 50))
        val attachments = mock(TaskAttachmentRepository::class.java)
        assertThrows(TaskOperationException::class.java) { upload(fake, attachments).execute(command("image/svg+xml")) }
        assertEquals(0, fake.stores)
        verifyNoInteractions(attachments)
    }

    private fun command(type: String) = UploadTaskAttachmentCommand("hotel", "task", "request", "file", type, byteArrayOf(1).inputStream())

    private fun upload(
        storage: TaskMediaStorage,
        attachments: TaskAttachmentRepository,
    ): UploadTaskAttachmentService {
        val access = mock(TaskAccess::class.java)
        `when`(access.actor("hotel")).thenReturn(TaskActor("GUEST", "guest", "hotel"))
        val tasks = mock(TaskRepository::class.java)
        `when`(
            tasks.find("hotel", "task", true),
        ).thenReturn(Task.create("task", "hotel", "room", "guest", TaskCategory.OTHER, "Help", null, "manual", now))
        return UploadTaskAttachmentService(
            Work(),
            access,
            tasks,
            attachments,
            storage,
            clock,
            com.diid.stayflow.task.application.port.outbound
                .TaskAudit {
                },
        )
    }

    private class RecordingStorage(
        private val result: TaskStoredMedia,
    ) : TaskMediaStorage {
        var stores = 0
        val deleted = mutableListOf<String>()

        override fun store(
            input: InputStream,
            acceptance: TaskMediaAcceptance,
        ): TaskStoredMedia {
            stores++
            return result
        }

        override fun open(key: String): InputStream = error("unused")

        override fun exists(key: String) = false

        override fun delete(key: String) {
            deleted += key
        }
    }
}
