package com.diid.stayflow.notification.domain.service

import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import java.time.Instant

class NotificationAccessPolicy {
    fun requireStaff(
        kind: String,
        id: String,
        actorScope: String?,
        scope: String,
        active: Boolean,
        accommodationActive: Boolean,
        manager: Boolean,
        startedAt: Instant?,
        expectedEndAt: Instant?,
        endedAt: Instant?,
        now: Instant,
    ) {
        notificationRequire(
            kind == "STAFF" && id.isNotBlank(),
            NotificationFailureKind.FORBIDDEN,
            "Notifications require a staff identity",
        )
        notificationRequire(actorScope == scope, NotificationFailureKind.NOT_FOUND, "Accommodation was not found")
        notificationRequire(
            active && accommodationActive,
            NotificationFailureKind.FORBIDDEN,
            "Staff notification access is unavailable",
        )
        notificationRequire(
            manager || (startedAt != null && startedAt <= now && expectedEndAt != null && now < expectedEndAt && endedAt == null),
            NotificationFailureKind.FORBIDDEN,
            "An active work shift is required",
            "WORK_SHIFT_REQUIRED",
        )
    }

    /** An Owner has no shift; owning the active accommodation is enough. */
    fun requireOwner(
        kind: String,
        id: String,
        active: Boolean,
        ownsAccommodation: Boolean,
        accommodationActive: Boolean,
    ) {
        notificationRequire(
            kind == "OWNER" && id.isNotBlank(),
            NotificationFailureKind.FORBIDDEN,
            "Notifications require an Owner identity",
        )
        notificationRequire(ownsAccommodation, NotificationFailureKind.NOT_FOUND, "Accommodation was not found")
        notificationRequire(active && accommodationActive, NotificationFailureKind.FORBIDDEN, "Owner notification access is unavailable")
    }
}
