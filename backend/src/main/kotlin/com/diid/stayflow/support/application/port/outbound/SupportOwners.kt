package com.diid.stayflow.support.application.port.outbound

/** The Owner account of a hotel as Support reaches it by mail. */
fun interface SupportOwners {
    /** Where to mail the Owner; null when the account is unknown. */
    fun contact(ownerId: String): SupportMailRecipient?
}
