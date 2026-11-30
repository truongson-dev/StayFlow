package com.diid.stayflow.shared.infrastructure.mail

import java.net.URI

/**
 * Where every transactional mail comes from and what it links to: the no-reply [from] sender, the public [console]
 * origin the buttons of Owner, Agency and Staff open, the private [adminConsole] origin the buttons of Admin open, the
 * [logo] image URL and the public [website] root.
 */
class MailSettings(
    val from: String,
    val console: URI,
    val adminConsole: URI,
    val logo: URI,
    val website: URI,
) {
    /** The Console origin a path under it belongs to: Admin pages live on the admin console, every other page on the public one. */
    fun consoleFor(path: String): URI = if (path == ADMIN_AREA || path.startsWith("$ADMIN_AREA/")) adminConsole else console

    private companion object {
        const val ADMIN_AREA = "/admin"
    }
}
