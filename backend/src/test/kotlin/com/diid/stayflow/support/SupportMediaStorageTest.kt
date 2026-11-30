package com.diid.stayflow.support

import com.diid.stayflow.support.adapter.outbound.media.FilesystemSupportMediaStorage
import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.exception.SupportFailureKind
import com.diid.stayflow.support.domain.service.SupportMediaPolicy
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path

class SupportMediaStorageTest {
    @TempDir lateinit var root: Path

    @Test fun `reject unsupported corrupt and oversized files without keeping blobs`() {
        val storage = FilesystemSupportMediaStorage(root)
        for ((type, bytes) in listOf(
            "audio/mpeg" to "audio".toByteArray(),
            "application/pdf" to "%PDF-1.4 truncated".toByteArray(),
            "image/webp" to "RIFFxxxxWEBP".toByteArray(),
            "image/png" to ByteArray(10 * 1024 * 1024 + 1),
            "image/jpeg" to byteArrayOf(),
        )) {
            assertThrows(SupportFailure::class.java) { storage.store(bytes.inputStream(), type) }
        }
        assertEquals(0L, Files.list(root).use { it.count() })
        assertThrows(SupportFailure::class.java) { storage.open("../outside") }
    }

    @Test fun `a file over 10 MB is too large while an empty one is corrupt media`() {
        val storage = FilesystemSupportMediaStorage(root)
        val large =
            assertThrows(SupportFailure::class.java) {
                storage.store(ByteArray(SupportMediaPolicy.MAX_BYTES.toInt() + 1).inputStream(), "image/png")
            }
        assertEquals("SUPPORT_MEDIA_TOO_LARGE" to SupportFailureKind.PAYLOAD_TOO_LARGE, large.code to large.kind)
        assertEquals(mapOf("maxBytes" to SupportMediaPolicy.MAX_BYTES), large.params)
        val empty = assertThrows(SupportFailure::class.java) { storage.store(byteArrayOf().inputStream(), "image/jpeg") }
        assertEquals("SUPPORT_MEDIA_CORRUPT" to SupportFailureKind.INVALID_INPUT, empty.code to empty.kind)
        val declared =
            assertThrows(SupportFailure::class.java) {
                SupportMediaPolicy.validate(
                    "application/pdf",
                    SupportMediaPolicy.MAX_BYTES + 1,
                )
            }
        assertEquals(SupportFailureKind.PAYLOAD_TOO_LARGE, declared.kind)
        assertEquals(0L, Files.list(root).use { it.count() })
    }

    @Test fun `valid PNG JPEG and WebP round trip`() {
        val storage = FilesystemSupportMediaStorage(root)
        for ((extension, type) in listOf("png" to "image/png", "jpg" to "image/jpeg", "webp" to "image/webp")) {
            val bytes = requireNotNull(javaClass.getResourceAsStream("/task-media/pixel.$extension")).use { it.readBytes() }
            val saved = storage.store(bytes.inputStream(), type)
            assertEquals(bytes.size.toLong(), saved.sizeBytes)
            assertArrayEquals(bytes, storage.open(saved.storageKey).use { it.readBytes() })
            storage.delete(saved.storageKey)
        }
    }
}
