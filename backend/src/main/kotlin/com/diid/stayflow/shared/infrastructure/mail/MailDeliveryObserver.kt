package com.diid.stayflow.shared.infrastructure.mail

/** Told how each mail ended, once per mail: sent, or given up on (refused after every attempt, unavailable transport, full queue). */
fun interface MailDeliveryObserver {
    fun delivered(sent: Boolean)

    companion object {
        val NONE = MailDeliveryObserver {}
    }
}
