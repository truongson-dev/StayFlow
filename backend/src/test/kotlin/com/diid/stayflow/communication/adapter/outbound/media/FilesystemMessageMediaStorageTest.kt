package com.diid.stayflow.communication.adapter.outbound.media

import com.diid.stayflow.communication.adapter.outbound.media.FilesystemMessageMediaStorage
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.nio.file.Path
import javax.imageio.ImageIO

class FilesystemMessageMediaStorageTest {
    @TempDir lateinit var directory: Path

    @Test fun `store checks actual type and download cannot escape storage root`() {
        val storage = FilesystemMessageMediaStorage(directory, 1024)
        val bytes = ByteArrayOutputStream().also { ImageIO.write(BufferedImage(1, 1, BufferedImage.TYPE_INT_RGB), "png", it) }.toByteArray()
        val stored = storage.store(bytes, "image/png", "../../unsafe.png")
        assertEquals("image/png", stored.mediaType)
        assertArrayEquals(bytes, storage.read(stored.storageKey).use { it.readBytes() })
        assertThrows(CommunicationFailure::class.java) { storage.store(bytes, "video/mp4", "fake.mp4") }
        assertThrows(CommunicationFailure::class.java) { storage.store("<script>alert(1)</script>".toByteArray(), "image/png", "fake.png") }
        assertThrows(CommunicationFailure::class.java) { storage.read("../secret") }
        val large = assertThrows(CommunicationFailure::class.java) { storage.store(ByteArray(1025), "image/png", "large.png") }
        assertEquals("COMMUNICATION_MEDIA_TOO_LARGE" to CommunicationFailureKind.PAYLOAD_TOO_LARGE, large.code to large.kind)
        assertEquals(mapOf("maxBytes" to 1024L), large.params)
        val empty = assertThrows(CommunicationFailure::class.java) { storage.store(ByteArray(0), "image/png", "empty.png") }
        assertEquals("COMMUNICATION_INVALID_MEDIA" to CommunicationFailureKind.INVALID_INPUT, empty.code to empty.kind)
        storage.remove(stored.storageKey)
    }
}
