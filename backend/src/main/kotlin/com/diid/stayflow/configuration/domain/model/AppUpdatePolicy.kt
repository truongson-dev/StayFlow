package com.diid.stayflow.configuration.domain.model

import com.diid.stayflow.configuration.domain.exception.invalid
import java.time.Instant

/**
 * [storeUrl] is the production store listing, used while no release pipeline has named a destination.
 * [actionSchemes] are the only URL schemes a pipeline may publish for the platform; administrators never supply URLs.
 */
enum class ClientPlatform(
    val storeUrl: String?,
    val actionSchemes: Set<String>,
) {
    ANDROID("https://play.google.com/store/apps/details?id=com.diid.stayflow", setOf("https")),

    /** `itms-beta` opens the TestFlight app on staging. */
    IOS("https://apps.apple.com/vn/app/stayflow/id6819527962", setOf("https", "itms-beta")),
    EXTENSION("https://chromewebstore.google.com/detail/onhjgcagmopmdihcefepiplgklmdbibm", setOf("https")),
    CONSOLE(null, emptySet()),
}

/** Build identifiers compare as dotted numbers: versionCode `3294`, CFBundleVersion `12.3294`, extension `0.1.12.3294`. */
val APP_BUILD = Regex("[0-9]{1,10}(\\.[0-9]{1,10}){0,3}")

data class AppUpdatePolicy(
    val platform: ClientPlatform,
    val version: String,
    val build: String,
    val notes: String,
    val published: Boolean,
    val revision: Long,
    val updatedAt: Instant,
    val actionUrl: String? = null,
) {
    init {
        if (!Regex("[0-9]{1,6}\\.[0-9]{1,6}\\.[0-9]{1,6}(\\.[0-9]{1,6})?").matches(version)) invalid("Invalid release version")
        if (!APP_BUILD.matches(build)) invalid("Invalid build identifier")
        if (notes.length > 500 || notes.any { it.isISOControl() && it != '\n' }) invalid("Invalid release notes")
        if (revision < 1) invalid("Invalid policy revision")
        if (actionUrl != null && !validActionUrl(platform, actionUrl)) invalid("Invalid update destination")
    }

    /** Where this environment installs the build from. */
    val destination: String? get() = actionUrl ?: platform.storeUrl

    /** True when both describe the same shipped build and destination; republishing it changes nothing. */
    fun sameRelease(other: AppUpdatePolicy) =
        platform == other.platform && version == other.version && build == other.build && actionUrl == other.actionUrl

    private companion object {
        private val URL_TEXT = Regex("[A-Za-z0-9._~:/?#\\[\\]@!$&'()*+,;=%-]{1,500}")

        fun validActionUrl(
            platform: ClientPlatform,
            value: String,
        ): Boolean {
            if (!URL_TEXT.matches(value)) return false
            val uri = runCatching { java.net.URI(value) }.getOrNull() ?: return false
            val scheme = uri.scheme?.lowercase() ?: return false
            return scheme in platform.actionSchemes && !uri.host.isNullOrBlank() && uri.userInfo == null
        }
    }
}
