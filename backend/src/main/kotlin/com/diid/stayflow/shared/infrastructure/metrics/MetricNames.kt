package com.diid.stayflow.shared.infrastructure.metrics

/**
 * Meter names of the StayFlow metrics contract, as Micrometer spells them: the Prometheus exporter turns dots into
 * underscores and adds `_total` to counters. Tag values come from closed sets, never from request data, so no tag can
 * carry a user id, an email or a name (the accommodation name in the info gauge is the one deliberate exception).
 */
object MetricNames {
    const val EXCEPTIONS = "stayflow.exceptions"
    const val SSE_CONNECTIONS = "stayflow.sse.connections"
    const val VOICE_ROOMS_ACTIVE = "stayflow.voice.rooms.active"
    const val USERS_ONLINE = "stayflow.users.online"
    const val ACCOMMODATIONS_ACTIVE = "stayflow.accommodations.active"
    const val ACCOMMODATION_REQUESTS = "stayflow.accommodation.requests"
    const val ACCOMMODATION_INFO = "stayflow.accommodation.info"
    const val CHECKINS = "stayflow.checkins"
    const val CHECKOUTS = "stayflow.checkouts"
    const val TASKS_OPEN = "stayflow.tasks.open"
    const val TASKS_SLA_OVERDUE = "stayflow.tasks.sla.overdue"
    const val PUSH_DELIVERIES = "stayflow.push.deliveries"
    const val MAIL_DELIVERIES = "stayflow.mail.deliveries"
    const val CHAT_MESSAGES = "stayflow.chat.messages"
    const val CLIENT_ERRORS = "stayflow.client.errors"
}

/** The `stream` tag of `stayflow_sse_connections`. */
enum class SseStream(
    val tag: String,
) {
    NOTIFICATION("notification"),
    CHECKIN_HANDOFF("checkin_handoff"),
}

/**
 * The `channel` tag of `stayflow_push_deliveries_total`: ordinary alerts to staff phones (FCM), to guest browsers (web
 * push), and the Apple push-to-talk wake-up of the voice channels (APNs, a separate transport from FCM).
 */
enum class PushChannel(
    val tag: String,
) {
    FCM("fcm"),
    WEBPUSH("webpush"),
    APNS_PTT("apns_ptt"),
}

/** The `sender` tag of `stayflow_chat_messages_total`. */
enum class ChatSender(
    val tag: String,
) {
    STAFF("staff"),
    GUEST("guest"),
}

/** The `kind` a frontend reports to `POST /api/telemetry/client-errors`. */
enum class ClientErrorKind(
    val tag: String,
) {
    JS_ERROR("js_error"),
    UNHANDLED_REJECTION("unhandled_rejection"),
    RENDER_ERROR("render_error"),
    API_5XX("api_5xx"),
    NETWORK("network"),
    ;

    companion object {
        fun of(tag: String?): ClientErrorKind? = entries.firstOrNull { it.tag == tag }
    }
}
