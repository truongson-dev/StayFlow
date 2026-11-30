package com.diid.stayflow.notification.adapter.outbound.push

import com.diid.stayflow.notification.domain.model.Notification
import org.springframework.context.MessageSource
import org.springframework.context.NoSuchMessageException
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Localized FCM title and body for one device. */
data class PushText(
    val title: String,
    val body: String,
)

/**
 * Renders push text in the device language from the notification kind and params.
 * User and database content (task content, sender names, message text, process names) is inserted as-is.
 * A row without params, or with params this renderer cannot use, keeps its stored title and body.
 */
class LocalizedPushText(
    private val messages: MessageSource,
) {
    fun render(
        intent: Notification,
        language: String,
    ): PushText {
        val locale = Locale.forLanguageTag(language)
        val params = intent.params
        if (params.isEmpty()) return stored(intent)
        return try {
            when (intent.kind) {
                "TASK_AVAILABLE", "TASK_REMINDER" -> task("notification.push.task.available.title", params, intent, locale)
                "TASK_ESCALATED" -> task("notification.push.task.escalated.title", params, intent, locale)
                "TASK_PROCESSING_REMINDER" -> task("notification.push.task.processing.reminder.title", params, intent, locale)
                "TASK_PROCESSING_OVERDUE" -> task("notification.push.task.processing.overdue.title", params, intent, locale)
                "TASK_RESUMED" -> task("notification.push.task.resumed.title", params, intent, locale)
                "TASK_ASSIGNED" -> task("notification.push.task.assigned.title", params, intent, locale)
                "TASK_RELEASED" -> task("notification.push.task.released.title", params, intent, locale)
                "TASK_COMPLETED" -> task("notification.push.task.completed.title", params, intent, locale)
                "TASK_GUEST_MESSAGE" -> task("notification.push.task.guest.message.title", params, intent, locale)
                "CHANNEL_MESSAGE" -> channel(params, intent, locale)
                "PROCESS_BOTTLENECK" -> bottleneck(params, intent, locale)
                "CHECKOUT_REQUESTED" -> checkoutRequested(params, intent, locale)
                "WORK_SHIFT_ENDING" -> shiftEnding(params, intent, locale)
                "GUEST_QR_READY" -> guestQrReady(params, intent, locale)
                Notification.SUBSCRIPTION_EXPIRING -> subscriptionExpiring(params, intent, locale)
                Notification.DEBT_DUE -> debtDue(params, intent, locale)
                else -> stored(intent)
            }
        } catch (_: NoSuchMessageException) {
            stored(intent)
        }
    }

    private fun task(
        titleKey: String,
        params: Map<String, Any>,
        intent: Notification,
        locale: Locale,
    ): PushText {
        val content = params["content"] as? String ?: return PushText(text(titleKey, locale), intent.body)
        // The room number tells apart the identical system tasks of different rooms; older rows carry none.
        val room = (params["roomCode"] as? String)?.takeIf(String::isNotBlank)
        return PushText(text(titleKey, locale), room?.let { text("notification.push.task.room.body", locale, it, content) } ?: content)
    }

    private fun channel(
        params: Map<String, Any>,
        intent: Notification,
        locale: Locale,
    ): PushText {
        val title =
            (params["senderName"] as? String)?.takeIf(String::isNotBlank)
                ?: when (params["senderKind"]) {
                    "GUEST" -> text("notification.push.channel.sender.guest", locale)
                    "STAFF" -> text("notification.push.channel.sender.staff", locale)
                    else -> intent.title
                }
        val count = (params["attachmentCount"] as? Number)?.toInt() ?: 0
        val body =
            (params["text"] as? String)?.takeIf(String::isNotBlank)
                ?: when {
                    count > 1 -> text("notification.push.channel.attachments", locale, count)
                    count == 1 -> text(attachmentKey(params["attachmentKind"]), locale)
                    else -> intent.body
                }
        return PushText(title, body)
    }

    private fun attachmentKey(kind: Any?) =
        when (kind) {
            "IMAGE" -> "notification.push.channel.image"
            "VIDEO" -> "notification.push.channel.video"
            else -> "notification.push.channel.attachment"
        }

    private fun bottleneck(
        params: Map<String, Any>,
        intent: Notification,
        locale: Locale,
    ): PushText {
        val name = params["processName"] as? String
        val count = (params["attentionCount"] as? Number)?.toInt()
        val body =
            if (name != null && count != null) {
                text("notification.push.process.bottleneck.body", locale, name, count)
            } else {
                intent.body
            }
        return PushText(text("notification.push.process.bottleneck.title", locale), body)
    }

    private fun checkoutRequested(
        params: Map<String, Any>,
        intent: Notification,
        locale: Locale,
    ): PushText {
        val code = params["bookingCode"] as? String
        val rooms = params["roomCodes"] as? String
        val body =
            if (code != null && rooms != null) text("notification.push.checkout.requested.body", locale, code, rooms) else intent.body
        return PushText(text("notification.push.checkout.requested.title", locale), body)
    }

    private fun shiftEnding(
        params: Map<String, Any>,
        intent: Notification,
        locale: Locale,
    ): PushText {
        val count = (params["heldTaskCount"] as? Number)?.toInt()
        val body = if (count != null) text("notification.push.shift.ending.body", locale, count) else intent.body
        return PushText(text("notification.push.shift.ending.title", locale), body)
    }

    /** The guest name stays in params for the in-app hand-over; a lock-screen push shows only the room. */
    private fun guestQrReady(
        params: Map<String, Any>,
        intent: Notification,
        locale: Locale,
    ): PushText {
        val room = (params["roomCode"] as? String)?.takeIf(String::isNotBlank)
        val body = if (room != null) text("notification.push.guest.qr.body", locale, room) else intent.body
        return PushText(text("notification.push.guest.qr.title", locale), body)
    }

    /** The lock instant is shown as a date in the property's own time zone, already formatted by Subscription. */
    private fun subscriptionExpiring(
        params: Map<String, Any>,
        intent: Notification,
        locale: Locale,
    ): PushText {
        val property = (params["propertyName"] as? String)?.takeIf(String::isNotBlank)
        val date = (params["expiresAtLocal"] as? String)?.takeIf(String::isNotBlank)
        val body =
            if (property != null &&
                date != null
            ) {
                text("notification.push.subscription.expiring.body", locale, property, date)
            } else {
                intent.body
            }
        return PushText(text("notification.push.subscription.expiring.title", locale), body)
    }

    /** A reminder names the supplier and the unpaid balance; the due date shows as the day, month and year it falls on. */
    private fun debtDue(
        params: Map<String, Any>,
        intent: Notification,
        locale: Locale,
    ): PushText {
        val overdue = params["stage"] == "OVERDUE"
        val party = (params["partyName"] as? String)?.takeIf(String::isNotBlank)
        val remaining = (params["remaining"] as? Number)?.toLong()
        val due = (params["dueDate"] as? String)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
        val title = text(if (overdue) "notification.push.debt.overdue.title" else "notification.push.debt.due.title", locale)
        val body =
            if (party != null && remaining != null && due != null) {
                text(
                    if (overdue) "notification.push.debt.overdue.body" else "notification.push.debt.due.body",
                    locale,
                    party,
                    remaining,
                    due.format(DateTimeFormatter.ofPattern("dd/MM/yyyy")),
                )
            } else {
                intent.body
            }
        return PushText(title, body)
    }

    private fun text(
        key: String,
        locale: Locale,
        vararg args: Any,
    ): String = messages.getMessage(key, args, locale)

    private fun stored(intent: Notification) = PushText(intent.title, intent.body)
}
