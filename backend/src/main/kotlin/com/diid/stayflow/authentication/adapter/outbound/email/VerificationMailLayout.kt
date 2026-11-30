package com.diid.stayflow.authentication.adapter.outbound.email

/** What one verification mail says before it is laid out. Every text is plain; the layout escapes it. */
data class VerificationMailContent(
    val language: String,
    val subject: String,
    val preheader: String,
    val tagline: String,
    val heading: String,
    val greeting: String,
    val intro: String,
    val focus: VerificationMailFocus,
    val securityTitle: String,
    /** Security advice under the focus: never share it, then what to do when the recipient did not ask for it. */
    val security: List<String>,
    /** Closing lines under the body, such as "Trân trọng," and the team name. */
    val signature: List<String>,
    val footer: VerificationMailFooter,
)

/** The one thing the recipient acts on, in its own box: a code to type, or a link to open. [validity] says how long it lasts. */
sealed interface VerificationMailFocus {
    val validity: String

    data class Code(
        val label: String,
        val code: String,
        override val validity: String,
    ) : VerificationMailFocus

    /** A button labelled [label]; [fallback] introduces the bare [url] under it for clients that drop styled links. */
    data class Link(
        val label: String,
        val url: String,
        override val validity: String,
        val fallback: String,
    ) : VerificationMailFocus
}

/** Notices and company details under the card; links are absolute. */
data class VerificationMailFooter(
    val notices: List<String>,
    val website: Pair<String, String>,
    val privacy: Pair<String, String>,
)

data class RenderedVerificationMail(
    val subject: String,
    val html: String,
    val text: String,
)

/**
 * Lays a verification mail out as table-based HTML with inline styles, plus a plain-text twin for clients that refuse HTML.
 * It follows the Support mail layout so every StayFlow mail looks alike: tables, solid colors, system fonts, and
 * the logo as a remote image at [logoUrl] rather than an attachment. The code or button sits in its own box so it reads at
 * a glance.
 */
class VerificationMailLayout(
    private val logoUrl: String,
) {
    fun render(content: VerificationMailContent) = RenderedVerificationMail(content.subject, html(content), text(content))

    private fun html(content: VerificationMailContent) =
        buildString {
            append("<!DOCTYPE html><html lang=\"").append(escape(content.language)).append("\"><head>")
            append("<meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">")
            append("<meta name=\"color-scheme\" content=\"light\"><title>").append(escape(content.subject)).append("</title></head>")
            append("<body style=\"margin:0;padding:0;background:$PAGE;\">")
            // Inbox preview line; hidden in the opened mail.
            append(
                "<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;\">",
            ).append(escape(content.preheader)).append("</div>")
            append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:$PAGE;\">")
            append("<tr><td align=\"center\" style=\"padding:32px 16px;\">")
            append(
                "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:560px;font-family:$FONT;\">",
            )
            brand(content.tagline)
            append("<tr><td style=\"background:#FFFFFF;border:1px solid $LINE;border-radius:16px;padding:32px 28px;\">")
            append("<h1 style=\"margin:0 0 16px;font-size:22px;line-height:30px;font-weight:700;color:$INK;\">")
            append(escape(content.heading)).append("</h1>")
            paragraph(content.greeting)
            paragraph(content.intro)
            focus(content.focus)
            security(content.securityTitle, content.security)
            signature(content.signature)
            append("</td></tr>")
            footer(content.footer)
            append("</table></td></tr></table></body></html>")
        }

    private fun StringBuilder.brand(tagline: String) {
        append("<tr><td style=\"padding:0 4px 16px;\"><table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\"><tr>")
        append("<td style=\"width:${LOGO}px;height:${LOGO}px;vertical-align:middle;\">")
        append("<img src=\"").append(escape(logoUrl)).append("\" width=\"$LOGO\" height=\"$LOGO\" alt=\"StayFlow\" ")
        append("style=\"display:block;width:${LOGO}px;height:${LOGO}px;border:0;border-radius:12px;\"></td>")
        append("<td style=\"padding-left:12px;vertical-align:middle;\">")
        append("<div style=\"font-size:20px;line-height:24px;font-weight:700;color:$INK;\">StayFlow</div>")
        append("<div style=\"font-size:12px;line-height:16px;color:$MUTED;\">").append(escape(tagline)).append("</div>")
        append("</td></tr></table></td></tr>")
    }

    private fun StringBuilder.paragraph(text: String) {
        append("<p style=\"margin:0 0 12px;font-size:15px;line-height:24px;color:$BODY;\">").append(escape(text)).append("</p>")
    }

    private fun StringBuilder.focus(focus: VerificationMailFocus) {
        append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:20px 0;\"><tr>")
        append("<td align=\"center\" style=\"background:$PALE;border:1px solid $BORDER;border-radius:12px;padding:20px 16px;\">")
        when (focus) {
            is VerificationMailFocus.Code -> {
                append("<div style=\"font-size:13px;line-height:18px;font-weight:600;color:$MUTED;text-transform:uppercase;")
                append("letter-spacing:0.04em;\">").append(escape(focus.label)).append("</div>")
                // The trailing letter spacing is balanced by the same left padding so the digits stay centered.
                append("<div style=\"margin-top:8px;padding-left:8px;font-family:$MONO;font-size:34px;line-height:42px;font-weight:700;")
                append("letter-spacing:8px;color:$PRIMARY;\">").append(escape(focus.code)).append("</div>")
                validity(focus.validity)
            }

            is VerificationMailFocus.Link -> {
                button(focus.label, focus.url)
                validity(focus.validity)
                append("<div style=\"margin-top:12px;font-size:12px;line-height:18px;color:$MUTED;\">")
                append(escape(focus.fallback)).append("</div>")
                append("<div style=\"font-size:12px;line-height:18px;word-break:break-all;\">")
                link(focus.url, focus.url)
                append("</div>")
            }
        }
        append("</td></tr></table>")
    }

    private fun StringBuilder.validity(text: String) {
        append("<div style=\"margin-top:8px;font-size:13px;line-height:20px;color:$BODY;\">").append(escape(text)).append("</div>")
    }

    /** The same solid button as the Support mail layout. */
    private fun StringBuilder.button(
        label: String,
        url: String,
    ) {
        append("<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" align=\"center\" style=\"margin:0 auto 6px;\"><tr>")
        append("<td style=\"background:$PRIMARY;border-radius:10px;\">")
        append("<a href=\"").append(escape(url)).append("\" target=\"_blank\" rel=\"noopener\" ")
        append("style=\"display:inline-block;padding:12px 28px;font-size:15px;line-height:20px;font-weight:600;color:#FFFFFF;")
        append("text-decoration:none;\">").append(escape(label)).append("</a></td></tr></table>")
    }

    private fun StringBuilder.security(
        title: String,
        lines: List<String>,
    ) {
        append("<div style=\"margin:0 0 6px;font-size:13px;line-height:20px;font-weight:700;color:$INK;\">")
        append(escape(title)).append("</div>")
        for (line in lines) {
            append("<p style=\"margin:0 0 6px;font-size:13px;line-height:20px;color:$BODY;\">").append(escape(line)).append("</p>")
        }
    }

    private fun StringBuilder.signature(lines: List<String>) {
        append("<p style=\"margin:24px 0 0;font-size:15px;line-height:24px;color:$BODY;\">")
        append(lines.joinToString("<br>", transform = ::escape)).append("</p>")
    }

    private fun StringBuilder.footer(footer: VerificationMailFooter) {
        append("<tr><td style=\"padding:20px 8px 0;text-align:center;\">")
        for (line in footer.notices) {
            append("<p style=\"margin:0 0 6px;font-size:12px;line-height:18px;color:$MUTED;\">").append(escape(line)).append("</p>")
        }
        append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:14px 0 0;\">")
        append("<tr><td style=\"border-top:1px solid $LINE;padding-top:14px;text-align:center;\">")
        append("<p style=\"margin:0 0 4px;font-size:12px;line-height:18px;font-weight:600;color:$BODY;\">")
        append(escape(COMPANY)).append("</p>")
        append("<p style=\"margin:0 0 8px;font-size:12px;line-height:18px;color:$MUTED;\">").append(escape(ADDRESS)).append("</p>")
        append("<p style=\"margin:0;font-size:12px;line-height:18px;color:$MUTED;\">")
        link("mailto:$SUPPORT_EMAIL", SUPPORT_EMAIL)
        append(" &middot; ")
        link(footer.website.second, footer.website.first)
        append(" &middot; ")
        link(footer.privacy.second, footer.privacy.first)
        append("</p>")
        append("<p style=\"margin:10px 0 0;font-size:12px;line-height:18px;color:$MUTED;\">&copy; StayFlow</p>")
        append("</td></tr></table></td></tr>")
    }

    private fun StringBuilder.link(
        href: String,
        label: String,
    ) {
        append("<a href=\"").append(escape(href)).append("\" target=\"_blank\" rel=\"noopener\" ")
        append("style=\"color:$PRIMARY;text-decoration:underline;\">").append(escape(label)).append("</a>")
    }

    /** The code or link line keeps its `label: value` shape: the e2e tooling reads the OTP from it. */
    private fun text(content: VerificationMailContent) =
        buildString {
            appendLine(content.heading).appendLine()
            appendLine(content.greeting).appendLine()
            appendLine(content.intro).appendLine()
            when (val focus = content.focus) {
                is VerificationMailFocus.Code -> appendLine("${focus.label}: ${focus.code}")
                is VerificationMailFocus.Link -> appendLine("${focus.label}: ${focus.url}")
            }
            appendLine(content.focus.validity).appendLine()
            appendLine(content.securityTitle)
            content.security.forEach { appendLine("- $it") }
            appendLine()
            content.signature.forEach { appendLine(it) }
            appendLine()
            content.footer.notices.forEach { appendLine(it) }
            appendLine()
            appendLine(COMPANY)
            appendLine(ADDRESS)
            appendLine("Email: $SUPPORT_EMAIL")
            appendLine("${content.footer.website.first}: ${content.footer.website.second}")
            appendLine("${content.footer.privacy.first}: ${content.footer.privacy.second}")
        }.trimEnd() + "\n"

    private fun escape(value: String) =
        buildString(value.length) {
            for (char in value) {
                when (char) {
                    '&' -> append("&amp;")
                    '<' -> append("&lt;")
                    '>' -> append("&gt;")
                    '"' -> append("&quot;")
                    '\'' -> append("&#39;")
                    else -> append(char)
                }
            }
        }

    private companion object {
        // StayFlow brand colors from @di/ui (brandColors), the same as the Support mail layout.
        const val PRIMARY = "#186E88"
        const val PALE = "#EDF6F8"
        const val BORDER = "#B6D6DF"
        const val PAGE = "#F3F7F9"
        const val INK = "#0B2A33"
        const val BODY = "#3D5A64"
        const val MUTED = "#6B8590"
        const val LINE = "#DCE7EC"
        const val FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,'Noto Sans',sans-serif"
        const val MONO = "'SFMono-Regular',Menlo,Consolas,'Liberation Mono',monospace"
        const val LOGO = 44

        // The provider as the public website names it; the same in every language.
        const val COMPANY = "Công ty TNHH Phát triển Trí tuệ số (DiiD)"
        const val ADDRESS = "188 Đường 30 tháng 4, Phường Hòa Cường, Thành phố Đà Nẵng, Việt Nam"
        const val SUPPORT_EMAIL = "info@diid.vn"
    }
}
