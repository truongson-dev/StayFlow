package com.diid.stayflow.shared.infrastructure.mail

/** What one branded mail says before it is laid out. Every text is plain; the layout escapes it. */
data class MailContent(
    val language: String,
    val subject: String,
    val preheader: String,
    val tagline: String,
    val badge: String,
    val heading: String,
    val paragraphs: List<String>,
    /** Progress as the reader sees it; empty hides the tracker. */
    val steps: List<String>,
    /** How many [steps] are done, from the first. */
    val reached: Int,
    val section: String,
    val details: List<MailDetail>,
    /** Button label and absolute URL. */
    val action: Pair<String, String>?,
    val note: String?,
    /** Closing lines under the body, such as "Trân trọng," and the team name. */
    val signature: List<String>,
    val footer: MailFooter,
    /**
     * A closed request shows its badge in neutral grey rather than the brand colour, so it reads as ended, not as news.
     * Its few details become tiles with icons and its closing line reads at body size, so the reason stands out.
     */
    val closed: Boolean = false,
)

/** One labelled value; [icon] marks its tile in a closed-request mail, [strong] sets a short value such as a code in bold. */
data class MailDetail(
    val label: String,
    val value: String,
    val icon: MailIcon? = null,
    val strong: Boolean = false,
)

/** Lucide icons rendered as brand-coloured PNG, served beside the logo by `GET /api/support/mail/{file}`. */
enum class MailIcon(
    val file: String,
) {
    CODE("icon-code.png"),
    REASON("icon-reason.png"),
}

/** Notices and company details under the card; links are absolute. */
data class MailFooter(
    val notices: List<String>,
    val website: Pair<String, String>,
    val privacy: Pair<String, String>,
)

data class RenderedMail(
    val subject: String,
    val html: String,
    val text: String,
)

/**
 * Lays a mail out as table-based HTML with inline styles, plus a plain-text twin for clients that refuse HTML.
 * Mail clients drop stylesheets, flexbox and web fonts, so the layout keeps to tables, solid colors and system fonts.
 * Authentication lays its verification mail out the same way, so every StayFlow mail looks alike.
 * The logo is a remote image at [logoUrl], not an attachment, so mail apps list no attached file; a client that blocks
 * remote images shows its alt text instead. Icons are served on the same path as the logo, so they need no setting.
 */
class MailLayout(
    private val logoUrl: String,
) {
    private val assets = logoUrl.substring(0, logoUrl.lastIndexOf('/') + 1)

    fun render(content: MailContent) = RenderedMail(content.subject, html(content), text(content))

    private fun html(content: MailContent) =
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
            brand(content)
            append("<tr><td style=\"background:#FFFFFF;border:1px solid $LINE;border-radius:16px;padding:32px 28px;\">")
            badge(content.badge, content.closed)
            val headingSize = if (content.closed) "24px;line-height:32px" else "22px;line-height:30px"
            append("<h1 style=\"margin:16px 0 12px;font-size:$headingSize;font-weight:700;color:$INK;\">")
            append(escape(content.heading)).append("</h1>")
            for (paragraph in content.paragraphs) {
                append(
                    "<p style=\"margin:0 0 12px;font-size:15px;line-height:24px;color:$BODY;\">",
                ).append(escape(paragraph)).append("</p>")
            }
            steps(content.steps, content.reached)
            if (content.closed) tiles(content.section, content.details) else details(content.section, content.details)
            content.action?.let { (label, url) -> action(label, url, arrow = content.closed) }
            content.note?.let {
                val size = if (content.closed) "margin:20px 0 0;font-size:15px;line-height:24px;color:$BODY;" else NOTE
                append("<p style=\"$size\">").append(escape(it)).append("</p>")
            }
            signature(content.signature, teamInBold = content.closed)
            append("</td></tr>")
            footer(content.footer)
            append("</table></td></tr></table></body></html>")
        }

    private fun StringBuilder.brand(content: MailContent) {
        append("<tr><td style=\"padding:0 4px 16px;\"><table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\"><tr>")
        append("<td style=\"width:${LOGO}px;height:${LOGO}px;vertical-align:middle;\">")
        append("<img src=\"").append(escape(logoUrl)).append("\" width=\"$LOGO\" height=\"$LOGO\" alt=\"StayFlow\" ")
        append("style=\"display:block;width:${LOGO}px;height:${LOGO}px;border:0;border-radius:12px;\"></td>")
        append("<td style=\"padding-left:12px;vertical-align:middle;\">")
        append("<div style=\"font-size:20px;line-height:24px;font-weight:700;color:$INK;\">StayFlow</div>")
        append("<div style=\"font-size:12px;line-height:16px;color:$MUTED;\">").append(escape(content.tagline)).append("</div>")
        append("</td></tr></table></td></tr>")
    }

    private fun StringBuilder.badge(
        text: String,
        closed: Boolean,
    ) {
        val (background, border, color) = if (closed) Triple(CLOSED_PALE, CLOSED_BORDER, CLOSED_INK) else Triple(PALE, BORDER, PRIMARY)
        append("<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\"><tr>")
        append("<td style=\"background:$background;border:1px solid $border;border-radius:999px;padding:4px 12px;")
        append("font-size:12px;line-height:18px;font-weight:600;color:$color;\">").append(escape(text)).append("</td>")
        append("</tr></table>")
    }

    private fun StringBuilder.steps(
        steps: List<String>,
        reached: Int,
    ) {
        if (steps.isEmpty()) return
        val width = 100 / steps.size
        append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:12px 0 4px;\"><tr>")
        steps.forEachIndexed { index, label ->
            val done = index < reached
            val current = index == reached
            val (fill, ring, mark) =
                when {
                    done -> Triple(PRIMARY, PRIMARY, "#FFFFFF")
                    current -> Triple("#FFFFFF", PRIMARY, PRIMARY)
                    else -> Triple("#FFFFFF", LINE, MUTED)
                }
            append("<td width=\"$width%\" align=\"center\" valign=\"top\" style=\"padding:8px 4px;\">")
            append("<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\"><tr>")
            append("<td style=\"width:28px;height:28px;border-radius:14px;background:$fill;border:2px solid $ring;text-align:center;")
            append("vertical-align:middle;font-size:13px;font-weight:700;color:$mark;\">")
            append(if (done) "&#10003;" else (index + 1).toString())
            append("</td></tr></table>")
            append("<div style=\"margin-top:8px;font-size:12px;line-height:16px;font-weight:")
            append(if (done || current) "600;color:$INK;" else "400;color:$MUTED;").append("\">")
            append(escape(label)).append("</div></td>")
        }
        append("</tr></table>")
    }

    private fun StringBuilder.details(
        section: String,
        rows: List<MailDetail>,
    ) {
        if (rows.isEmpty()) return
        append("<div style=\"margin:20px 0 8px;font-size:13px;line-height:18px;font-weight:700;color:$INK;text-transform:uppercase;")
        append("letter-spacing:0.04em;\">").append(escape(section)).append("</div>")
        // A plain list on the card, each label above its value: on a phone the value gets the full width, so a long one
        // such as a cancel reason wraps evenly instead of squeezing into a second column.
        append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"border-top:1px solid $LINE;\">")
        for ((label, value) in rows) {
            append("<tr><td style=\"padding:12px 0;border-bottom:1px solid $LINE;\">")
            append("<div style=\"font-size:13px;line-height:18px;color:$MUTED;\">").append(escape(label)).append("</div>")
            append("<div style=\"margin-top:2px;font-size:15px;line-height:22px;font-weight:500;color:$INK;word-break:break-word;\">")
            append(escape(value).replace("\n", "<br>")).append("</div></td></tr>")
        }
        append("</table>")
    }

    /**
     * Each detail on its own soft tile, its icon in a brand-tinted square, label above value. The section title takes the
     * brand colour over a hairline. Images blocked in the client leave the empty square, and the words still read whole.
     */
    private fun StringBuilder.tiles(
        section: String,
        rows: List<MailDetail>,
    ) {
        if (rows.isEmpty()) return
        append("<div style=\"margin:24px 0 12px;padding-bottom:10px;border-bottom:1px solid $LINE;font-size:13px;line-height:18px;")
        append("font-weight:700;color:$PRIMARY;text-transform:uppercase;letter-spacing:0.04em;\">").append(escape(section)).append("</div>")
        append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\">")
        for (row in rows) {
            append("<tr><td style=\"padding:0 0 10px;\">")
            append("<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" ")
            append("style=\"background:$TILE;border-radius:12px;\"><tr>")
            row.icon?.let { icon ->
                append("<td width=\"40\" valign=\"middle\" style=\"width:40px;padding:14px 0 14px 14px;\">")
                append("<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\"><tr>")
                append("<td align=\"center\" valign=\"middle\" style=\"width:40px;height:40px;background:$ICON_BOX;border-radius:10px;\">")
                append("<img src=\"").append(escape(assets + icon.file)).append("\" width=\"20\" height=\"20\" alt=\"\" ")
                append("style=\"display:block;margin:0 auto;width:20px;height:20px;border:0;\"></td></tr></table></td>")
            }
            append("<td valign=\"middle\" style=\"padding:12px 16px 12px 14px;\">")
            append("<div style=\"font-size:13px;line-height:18px;color:$MUTED;\">").append(escape(row.label)).append("</div>")
            append("<div style=\"margin-top:2px;font-size:15px;line-height:22px;font-weight:").append(if (row.strong) "700" else "500")
            append(";color:$INK;word-break:break-word;\">").append(escape(row.value).replace("\n", "<br>")).append("</div>")
            append("</td></tr></table></td></tr>")
        }
        append("</table>")
    }

    private fun StringBuilder.action(
        label: String,
        url: String,
        arrow: Boolean,
    ) {
        append("<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:").append(if (arrow) "14px" else "24px")
        append(" 0 0;\"><tr><td style=\"background:$PRIMARY;border-radius:10px;\">")
        append("<a href=\"").append(escape(url)).append("\" target=\"_blank\" rel=\"noopener\" ")
        append("style=\"display:inline-block;padding:12px 24px;font-size:15px;line-height:20px;font-weight:600;color:#FFFFFF;")
        append("text-decoration:none;\">").append(escape(label))
        if (arrow) append("&nbsp;&nbsp;&rarr;")
        append("</a></td></tr></table>")
    }

    private fun StringBuilder.signature(
        lines: List<String>,
        teamInBold: Boolean,
    ) {
        if (lines.isEmpty()) return
        append("<p style=\"margin:24px 0 0;font-size:15px;line-height:24px;color:$BODY;\">")
        lines.forEachIndexed { index, line ->
            if (index > 0) append("<br>")
            if (teamInBold && index == lines.lastIndex) {
                append("<strong style=\"font-weight:700;color:$INK;\">").append(escape(line)).append("</strong>")
            } else {
                append(escape(line))
            }
        }
        append("</p>")
    }

    private fun StringBuilder.footer(footer: MailFooter) {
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

    private fun text(content: MailContent) =
        buildString {
            appendLine(content.heading).appendLine()
            content.paragraphs.forEach { appendLine(it).appendLine() }
            if (content.steps.isNotEmpty()) {
                content.steps.forEachIndexed { index, step -> appendLine((if (index < content.reached) "[x] " else "[ ] ") + step) }
                appendLine()
            }
            if (content.details.isNotEmpty()) {
                appendLine(content.section)
                content.details.forEach { appendLine("- ${it.label}: ${it.value}") }
                appendLine()
            }
            content.action?.let { (label, url) -> appendLine("$label: $url").appendLine() }
            content.note?.let { appendLine(it).appendLine() }
            if (content.signature.isNotEmpty()) {
                content.signature.forEach { appendLine(it) }
                appendLine()
            }
            if (content.footer.notices.isNotEmpty()) {
                content.footer.notices.forEach { appendLine(it) }
                appendLine()
            }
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
        // StayFlow brand colors from @di/ui (brandColors).
        const val PRIMARY = "#186E88"
        const val PALE = "#EDF6F8"
        const val BORDER = "#B6D6DF"
        const val PAGE = "#F3F7F9"
        const val INK = "#0B2A33"
        const val BODY = "#3D5A64"
        const val MUTED = "#6B8590"
        const val LINE = "#DCE7EC"

        // Neutral grey for a closed request: calm rather than alarming, since closing can be the visitor's own wish.
        const val CLOSED_PALE = "#F1F4F5"
        const val CLOSED_BORDER = "#D5DDE0"
        const val CLOSED_INK = "#5B6B72"

        // Tiles of the closed-request mail: a soft card on the white card, its icon in a brand-tinted square.
        const val TILE = "#F4F8FA"
        const val ICON_BOX = "#E1EFF3"
        const val NOTE = "margin:20px 0 0;font-size:13px;line-height:20px;color:$MUTED;"
        const val FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,'Noto Sans',sans-serif"
        const val LOGO = 44

        // The provider as the public website names it; the same in every language.
        const val COMPANY = "Công ty TNHH Phát triển Trí tuệ số (DiiD)"
        const val ADDRESS = "188 Đường 30 tháng 4, Phường Hòa Cường, Thành phố Đà Nẵng, Việt Nam"
        const val SUPPORT_EMAIL = "info@diid.vn"
    }
}
