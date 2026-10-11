package com.diid.stayflow.task

import com.diid.stayflow.task.adapter.outbound.media.FilesystemTaskMediaStorage
import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.exception.TaskFailureKind
import com.diid.stayflow.task.domain.service.TaskMediaPolicy
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path

class TaskMediaStorageTest {
    @TempDir lateinit var root: Path

    private fun fixture(name: String) = requireNotNull(javaClass.getResourceAsStream("/task-media/$name")).use { it.readBytes() }

    @Test fun `invalid signature oversized and header-only media leave no visible blob`() {
        val storage = FilesystemTaskMediaStorage(root, 5000, 5000)
        assertThrows(TaskFailure::class.java) { storage.store("fake png".byteInputStream(), TaskMediaPolicy.accept("image/png")) }
        assertThrows(TaskFailure::class.java) { storage.store(ByteArray(5001).inputStream(), TaskMediaPolicy.accept("video/mp4")) }
        for ((name, type) in listOf(
            "pixel.png" to "image/png",
            "pixel.jpg" to "image/jpeg",
            "pixel.webp" to "image/webp",
            "clip.mp4" to "video/mp4",
            "clip.mov" to "video/quicktime",
            "clip.webm" to "video/webm",
        )) {
            val bytes = fixture(name)
            assertThrows(
                TaskFailure::class.java,
            ) { storage.store(bytes.take(12).toByteArray().inputStream(), TaskMediaPolicy.accept(type)) }
            assertThrows(TaskFailure::class.java) {
                storage.store(bytes.take(bytes.size / 2).toByteArray().inputStream(), TaskMediaPolicy.accept(type))
            }
        }
        assertEquals(0L, Files.list(root).use { it.count() })
    }

    @Test fun `media over its type limit is too large with that limit`() {
        val storage = FilesystemTaskMediaStorage(root, 4000, 5000)
        for ((type, limit) in listOf("image/png" to 4000L, "video/mp4" to 5000L)) {
            val failure =
                assertThrows(TaskFailure::class.java) {
                    storage.store(ByteArray(limit.toInt() + 1).inputStream(), TaskMediaPolicy.accept(type))
                }
            assertEquals("TASK_MEDIA_TOO_LARGE" to TaskFailureKind.PAYLOAD_TOO_LARGE, failure.code to failure.kind)
            assertEquals(mapOf("maxBytes" to limit), failure.params)
        }
        assertEquals(0L, Files.list(root).use { it.count() })
    }

    @Test fun `real encoded image and video fixtures pass bounded validation`() {
        val storage = FilesystemTaskMediaStorage(root, 5000, 5000)
        for ((name, type) in listOf(
            "pixel.png" to "image/png",
            "pixel.jpg" to "image/jpeg",
            "pixel.webp" to "image/webp",
            "clip.mp4" to "video/mp4",
            "clip.mov" to "video/quicktime",
            "clip.webm" to "video/webm",
        )) {
            val bytes = fixture(name)
            val saved = storage.store(bytes.inputStream(), TaskMediaPolicy.accept(type))
            assertArrayEquals(bytes, storage.open(saved.storageKey).use { it.readBytes() })
        }
    }

    @Test fun `storage keys cannot escape the private directory`() {
        val storage = FilesystemTaskMediaStorage(root, 5000, 5000)
        assertThrows(TaskFailure::class.java) { storage.open("../secret") }
        val png = fixture("pixel.png")
        val saved = storage.store(png.inputStream(), TaskMediaPolicy.accept("image/png"))
        assertTrue(storage.exists(saved.storageKey))
        storage.delete(saved.storageKey)
        assertFalse(storage.exists(saved.storageKey))
    }

    @Test fun `framing budget rejects many empty boxes and EBML elements before missing metadata`() {
        val storage = FilesystemTaskMediaStorage(root, 1000000, 1000000)
        val clip = fixture("clip.mp4")
        val ftypSize =
            java.nio.ByteBuffer
                .wrap(clip, 0, 4)
                .int
        val free = byteArrayOf(0, 0, 0, 8, 102, 114, 101, 101)
        val mp4 = clip.take(ftypSize).toByteArray() + ByteArray(10001 * 8) { free[it % 8] }
        val boxes = assertThrows(TaskFailure::class.java) { storage.store(mp4.inputStream(), TaskMediaPolicy.accept("video/mp4")) }
        assertTrue(boxes.message!!.contains("10000 structure"), boxes.message)
        val header =
            byteArrayOf(0x1a, 0x45, 0xdf.toByte(), 0xa3.toByte(), 0x87.toByte(), 0x42, 0x82.toByte(), 0x84.toByte(), 119, 101, 98, 109)
        val ebml = header + ByteArray(10001 * 2) { if (it % 2 == 0) 0xec.toByte() else 0x80.toByte() }
        val elements = assertThrows(TaskFailure::class.java) { storage.store(ebml.inputStream(), TaskMediaPolicy.accept("video/webm")) }
        assertTrue(elements.message!!.contains("10000 structure"), elements.message)
        assertEquals(0L, Files.list(root).use { it.count() })
        // A fresh verification has its own full budget after previous rejection.
        assertDoesNotThrow { storage.store(fixture("clip.mp4").inputStream(), TaskMediaPolicy.accept("video/mp4")) }
    }
}
