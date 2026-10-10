package com.diid.stayflow.shared.infrastructure.metrics

/**
 * The frontend that sent a request, read from `X-StayFlow-Client: <app>/<version>`. Only the app name is ever a metric tag:
 * the version, an unknown app or a missing header would otherwise let a caller mint new series.
 */
object ClientApp {
    const val HEADER = "X-StayFlow-Client"
    const val OTHER = "other"

    val KNOWN: Set<String> = setOf("extension", "mobile", "pwa", "console")

    private const val MAX_HEADER_LENGTH = 64

    /** The known app named by [header], or [OTHER] when the header is missing, malformed or names another app. */
    fun of(header: String?): String = known(header) ?: OTHER

    /** The known app named by [header], or null: the public telemetry endpoint accepts only these when nobody is signed in. */
    fun known(header: String?): String? {
        if (header == null || header.length > MAX_HEADER_LENGTH) return null
        return header
            .substringBefore('/')
            .trim()
            .lowercase()
            .takeIf { it in KNOWN }
    }
}
