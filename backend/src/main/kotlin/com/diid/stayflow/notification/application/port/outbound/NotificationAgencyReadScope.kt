package com.diid.stayflow.notification.application.port.outbound

import com.diid.stayflow.notification.domain.model.AgencyNotificationScope

/** Snapshot of current Property ownership and platform read permissions for this Agency. */
fun interface NotificationAgencyReadScope {
    fun read(agencyId: String): AgencyNotificationScope
}
