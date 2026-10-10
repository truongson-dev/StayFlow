package com.diid.stayflow.shared.infrastructure.mail

/** One finished mail for one recipient: HTML with a plain-text twin. [replyTo] is set when the reader should answer someone other than the no-reply box. */
data class OutboundMail(
    val to: String,
    val subject: String,
    val text: String,
    val html: String,
    val replyTo: String? = null,
)
