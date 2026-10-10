package com.diid.stayflow.support.application.port.outbound

/** The Admin accounts that are active now. */
interface SupportAdmins {
    fun activeIds(): Set<String>

    /** Where to mail each active Admin. */
    fun activeContacts(): List<SupportMailRecipient>
}
