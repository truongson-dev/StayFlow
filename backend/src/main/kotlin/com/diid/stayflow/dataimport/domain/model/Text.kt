package com.diid.stayflow.dataimport.domain.model

import java.text.Normalizer
import java.util.Locale

/** How text from a hotel's file is compared: without case, accents, edge or repeated spaces. */
object Text {
    private val accents = Regex("\\p{M}+")
    private val spaces = Regex("\\s+")

    fun key(value: String): String =
        Normalizer
            .normalize(value, Normalizer.Form.NFD)
            .replace(accents, "")
            .replace('đ', 'd')
            .replace('Đ', 'D')
            .lowercase(Locale.ROOT)
            .replace(spaces, " ")
            .trim()

    fun same(
        a: String,
        b: String,
    ): Boolean = key(a) == key(b)

    /** A header written with a trailing asterisk or colon is still the same header. */
    fun header(value: String): String = key(value).trimEnd('*', ':', ' ')
}
