package com.diid.stayflow.support.application.port.outbound

import java.io.InputStream

interface SupportMediaStorage {
    fun store(
        input: InputStream,
        contentType: String,
    ): SupportStoredMedia

    fun open(key: String): InputStream

    fun delete(key: String)
}

data class SupportStoredMedia(
    val storageKey: String,
    val sizeBytes: Long,
)
