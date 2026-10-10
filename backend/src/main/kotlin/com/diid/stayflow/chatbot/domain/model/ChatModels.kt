package com.diid.stayflow.chatbot.domain.model

import java.time.Instant

/** Scope is captured from authentication and authorization, never from model arguments. */
data class ChatScope(
    val actorType: String,
    val actorId: String,
    val accommodationId: String,
)

enum class ChatOutcome { SUCCESS, CLARIFY, REJECT }

enum class ChatIntent { SOCIAL, HOTEL_READ, PRODUCT_HELP, NEED_CLARIFICATION, UNSUPPORTED_WRITE, OUT_OF_SCOPE, ATTACK_OR_EXFILTRATION }

/** Public product documents (FAQ, user guide, privacy policy, terms), the same for every hotel. */
object ChatHelpDocs {
    const val TOOL = "search_help_docs"
    const val TARGET_TYPE = "HELP_DOC"
}

/**
 * Handles the model sees instead of values. A private value (a person's name, free text) gets a short random handle;
 * a public record label (room number, booking code) is its own handle, so the model can match it to the question and
 * the backend can still link the record. The 32-hex form is kept only for conversations stored before this format.
 */
object ChatAliases {
    private val publicLabel = Regex("[\\p{L}\\p{N}][\\p{L}\\p{N} ._/-]{0,39}")
    val PATTERN = Regex("\\{\\{(?:p_[a-z]{6}|p_[a-f0-9]{32}|[\\p{L}\\p{N}][\\p{L}\\p{N} ._/-]{0,39})}}")
    val BARE_PRIVATE = Regex("(?<![a-zA-Z0-9_{])p_(?:[a-z]{6}|[a-f0-9]{32})(?![a-zA-Z0-9_}])")

    /** Reuses the handle already given to the same value and record, otherwise mints one no other binding has. */
    fun bind(
        value: String,
        permission: String?,
        type: String?,
        id: String?,
        public: Boolean,
        known: List<PrivateBinding>,
    ): PrivateBinding {
        known
            .firstOrNull { it.value == value && it.permission == permission && it.entityType == type && it.entityId == id }
            ?.let { return it }
        val taken = known.mapTo(HashSet()) { it.alias }
        val label = value.trim()
        val alias =
            if (public && publicLabel.matches(label) && !label.startsWith("p_") && "{{$label}}" !in taken) {
                "{{$label}}"
            } else {
                generateSequence { "{{p_" + (1..6).map { ('a'..'z').random() }.joinToString("") + "}}" }.first { it !in taken }
            }
        return PrivateBinding(alias, value, permission, type, id)
    }
}

data class PrivateBinding(
    val alias: String,
    val value: String,
    val permission: String? = null,
    val entityType: String? = null,
    val entityId: String? = null,
) {
    /** A public label is its own handle, so the model may also write it as plain text. */
    val public: Boolean get() = alias == "{{${value.trim()}}}"
}

data class ChatReference(
    val actionId: String,
    val sourceKey: String,
    val label: String,
    val targetType: String,
    val targetId: String,
    val permission: String,
    val asOf: Instant,
)

data class StoredMessage(
    val id: String,
    val seq: Long,
    val role: String,
    val content: String,
    val safeContent: String,
    val outcome: ChatOutcome,
    val permissions: Set<String>,
    val contextEligible: Boolean = true,
    val createdAt: Instant,
)

data class ConversationSnapshot(
    val id: String,
    val revision: Long,
    val lastSeq: Long,
    val summary: String,
    val summaryThroughSeq: Long,
    val summaryPermissions: Set<String>,
    val messages: List<StoredMessage>,
    val bindings: List<PrivateBinding>,
)

data class RequestLease(
    val id: String,
    val token: String,
    val replayMessageId: String? = null,
)

data class ToolDefinition(
    val name: String,
    val description: String,
    val schema: String,
    val permission: String,
)

data class ToolInvocation(
    val id: String,
    val name: String,
    val arguments: Map<String, String>,
)

data class ModelMessage(
    val role: String,
    val text: String,
    val calls: List<ToolInvocation> = emptyList(),
    val callId: String? = null,
    val toolName: String? = null,
)

data class ModelReply(
    val text: String,
    val calls: List<ToolInvocation> = emptyList(),
    val inputTokens: Long? = null,
    val outputTokens: Long? = null,
)

/** The hotel the request runs in, so the assistant introduces itself as that hotel's and answers its name, address and hotline. */
data class ChatHotel(
    val name: String,
    val address: String?,
    val hotline: String?,
) {
    private fun clean(value: String?) =
        value
            ?.replace(Regex("[{}\\s]+"), " ")
            ?.trim()
            ?.take(120)
            ?.takeIf { it.isNotEmpty() }

    /**
     * Values for the prompt's `<hotel_*>` placeholders; `false` leaves a line out. Hotel staff typed them, so each is one
     * short line without alias braces. Short replies reject digits, so they get only a name without digits.
     */
    fun values(contacts: Boolean): Map<String, Any> {
        val name = clean(name)?.takeIf { contacts || it.none(Char::isDigit) } ?: return NO_VALUES
        return mapOf(
            "hotel_name" to name,
            "hotel_address" to (clean(address)?.takeIf { contacts } ?: false),
            "hotel_hotline" to (clean(hotline)?.takeIf { contacts } ?: false),
        )
    }

    /** The model may space out the hotline ("0236 3555 068"); write it back exactly as stored so the number checks see it. */
    fun canonical(text: String): String {
        val hotline = clean(hotline) ?: return text
        val digits = hotline.filter(Char::isDigit).takeIf { it.length >= 6 } ?: return text
        return Regex("(?<![0-9])[0-9][0-9 .-]{4,}[0-9](?![0-9])").replace(text) {
            if (it.value.filter(Char::isDigit) == digits) hotline else it.value
        }
    }

    companion object {
        val NO_VALUES: Map<String, Any> = mapOf("hotel_name" to false, "hotel_address" to false, "hotel_hotline" to false)
    }
}

data class AnswerDraft(
    val message: String,
    val sources: List<String>,
)

data class ToolEvidence(
    val safeText: String,
    val references: List<ChatReference>,
    val bindings: List<PrivateBinding>,
    val permission: String,
)

data class ChatCommit(
    val scope: ChatScope,
    val lease: RequestLease,
    val conversation: ConversationSnapshot,
    val question: String,
    val safeQuestion: String,
    val answer: String,
    val outcome: ChatOutcome,
    val permissions: Set<String>,
    val bindings: List<PrivateBinding>,
    val references: List<ChatReference>,
    val summary: String,
    val summaryThroughSeq: Long,
    val summaryPermissions: Set<String>,
)

/** A source proves provenance; only these single-record targets are interactive. */
object ChatRecordActions {
    val permissions =
        mapOf(
            "BOOKING" to "booking.booking.read",
            "ROOM" to "property.room.read",
            "STAFF" to "staff.account.read",
            "INVENTORY_ITEM" to "inventory.item.read",
            "RESERVATION" to "reservation.reservation.read",
            "TASK" to "task.task.read",
            "DEBT" to "finance.debt.read",
            "BOOKING_FOLIO" to "billing.folio.read",
            "RESERVATION_FOLIO" to "billing.folio.read",
            "GUEST" to "guest.guest.read",
            "INVENTORY_DOCUMENT" to "inventory.document.read",
            "SERVICE_ORDER" to "inventory.service_order.read",
            "EINVOICE" to "einvoice.invoice.read",
            "AUDIT_EVENT" to "audit.event.read",
        )
}
