package com.diid.stayflow.communication.application.port.outbound

import com.diid.stayflow.communication.application.command.CommunicationActorInput
import com.diid.stayflow.communication.domain.model.CommunicationActor
import java.io.InputStream

interface CommunicationIdentity {
    fun current(): CommunicationActorInput

    fun authenticate(token: String): CommunicationActorInput
}

interface CommunicationAuthorization {
    fun validate(
        actor: CommunicationActor,
        accommodationId: String,
    )

    fun requireCapability(
        actor: CommunicationActor,
        accommodationId: String,
        capability: String,
        lock: Boolean = false,
    )
}

interface CommunicationUnitOfWork {
    fun <T> execute(block: () -> T): T

    fun afterRollback(action: () -> Unit)
}

data class TaskChannelContext(
    val taskId: String,
    val accommodationId: String,
    val reservationId: String?,
    val assigneeStaffId: String?,
    val readOnly: Boolean,
)

/** Tells Task a guest wrote in the chat of request [taskId] nobody holds, so its dispatchers hear of it (REQ-04). */
fun interface CommunicationGuestMessageAlerts {
    fun unanswered(
        accommodationId: String,
        taskId: String,
        messageId: String,
        preview: String,
    )
}

fun interface CommunicationTaskContext {
    fun read(
        taskId: String,
        accommodationId: String,
    ): TaskChannelContext?
}

interface MessageMediaStorage {
    fun store(
        content: ByteArray,
        claimedMediaType: String?,
        originalFilename: String?,
    ): StoredMessageMedia

    fun read(storageKey: String): InputStream

    fun exists(storageKey: String): Boolean

    fun remove(storageKey: String)

    fun digest(content: ByteArray): String
}

data class StoredMessageMedia(
    val storageKey: String,
    val mediaType: String,
    val sizeBytes: Long,
)

/** Adapter defers publication until transaction commit. Carries invalidation metadata, never chat contents. */
fun interface CommunicationUpdates {
    fun changed(
        accommodationId: String,
        channelId: String,
    )
}
