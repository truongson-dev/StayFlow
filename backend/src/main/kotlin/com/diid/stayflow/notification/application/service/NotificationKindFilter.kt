package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import com.diid.stayflow.notification.domain.model.Notification

/** A client may leave known kinds out of its inbox (the Extension leaves the phone-only GUEST_QR_READY to the app). */
internal fun requireKnownKinds(kinds: Set<String>): Set<String> {
    notificationRequire(kinds.all(Notification.KINDS::contains), NotificationFailureKind.INVALID_INPUT, "Unsupported notification kind")
    return kinds
}
