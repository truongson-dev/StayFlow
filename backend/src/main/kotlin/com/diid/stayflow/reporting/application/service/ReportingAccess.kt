package com.diid.stayflow.reporting.application.service

import com.diid.stayflow.reporting.application.port.outbound.ReportingAccommodations
import com.diid.stayflow.reporting.application.port.outbound.ReportingActor
import com.diid.stayflow.reporting.application.port.outbound.ReportingAuthorization
import com.diid.stayflow.reporting.application.port.outbound.ReportingIdentity
import com.diid.stayflow.reporting.domain.model.ReportingAccommodation
import java.time.Clock
import java.time.Instant

/** The accommodation a reporting call reads and the instant it reads at. */
class ReportingScope(
    val accommodation: ReportingAccommodation,
    val now: Instant,
    internal val actor: ReportingActor,
) {
    val id get() = accommodation.id
    val today get() = accommodation.today(now)
}

/**
 * Authorizes before reading the accommodation so a foreign scope never leaks its settings. Reports are reads, so the
 * PMS mode does not gate them (contract 00 §2); outside native mode they are simply empty.
 */
class ReportingAccess(
    private val identity: ReportingIdentity,
    private val authorization: ReportingAuthorization,
    private val accommodations: ReportingAccommodations,
    private val clock: Clock,
) {
    fun require(
        accommodationId: String,
        permission: String,
    ): ReportingScope {
        val actor = identity.current()
        authorization.require(actor, accommodationId, permission)
        return ReportingScope(accommodations.read(accommodationId), clock.instant(), actor)
    }

    fun allows(
        scope: ReportingScope,
        permission: String,
    ): Boolean = authorization.allows(scope.actor, scope.id, permission)
}

object ReportingPermission {
    const val DASHBOARD_READ = "reporting.dashboard.read"
    const val REPORT_READ = "reporting.report.read"
    const val REPORT_EXPORT = "reporting.report.export"
    const val NIGHT_AUDIT_READ = "reporting.night_audit.read"
    const val ANALYTICS_READ = "reporting.analytics.read"
}
