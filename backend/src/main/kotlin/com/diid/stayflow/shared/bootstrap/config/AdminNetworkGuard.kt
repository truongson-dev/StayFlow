package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.adapter.inbound.web.security.AdminNetworkMarker
import org.slf4j.LoggerFactory

/**
 * Decides, once at startup, how the Admin network marker runs.
 *
 * Production enforces by default and must carry the shared secret: a missing or short secret stops the start instead
 * of leaving the Admin account reachable from outside. `enforced=false` is the break-glass for a private admin network
 * that is down: it admits every request, so it is allowed in production only because it needs a deliberate edit of the
 * host's environment file and a redeploy, and it is logged as an error on every start. Only the OS environment names
 * the deployment, so a property file cannot make a production process look like a development one. Outside production
 * a blank secret simply admits nobody.
 */
object AdminNetworkGuard {
    const val SECRET = "ADMIN_EDGE_SECRET"
    const val ENFORCED = "ADMIN_NETWORK_ENFORCED"
    const val SECRET_MIN_LENGTH = 32
    private val logger = LoggerFactory.getLogger(AdminNetworkGuard::class.java)

    /** Reads the setting strictly: a blank or misspelled value stops the start instead of silently choosing a side. */
    fun enforced(raw: String): Boolean =
        when (raw.trim().lowercase()) {
            "true" -> true
            "false" -> false
            else -> error("$ENFORCED must be true or false, but it is '$raw'")
        }

    fun marker(
        environment: Map<String, String>,
        enforced: Boolean,
        secret: String,
    ): AdminNetworkMarker {
        val production = environment[DevelopmentClockGuard.DEPLOYMENT] == "production"
        if (!enforced) {
            val message = "ADMIN NETWORK NOT ENFORCED: every request is treated as coming from the admin network."
            if (production) {
                logger.error("$message This is the break-glass setting; restore $ENFORCED=true as soon as possible.")
            } else {
                logger.warn(message)
            }
            return AdminNetworkMarker.unenforced()
        }
        val value = secret.trim()
        check(!production || value.isNotEmpty()) { "$SECRET is required when ${DevelopmentClockGuard.DEPLOYMENT}=production" }
        check(value.isEmpty() || value.length >= SECRET_MIN_LENGTH) { "$SECRET must be at least $SECRET_MIN_LENGTH characters" }
        return AdminNetworkMarker.enforced(value)
    }
}
