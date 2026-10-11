package com.diid.stayflow.communication.application.port.outbound

/**
 * Operational count of chat messages, called inside the unit of work that stores the message; the adapter counts it only
 * after that transaction commits. Recording never fails the send.
 */
fun interface ChatMessageCounter {
    /** One message was stored in a hotel channel. An Owner counts with staff: both are the hotel's own side of the conversation. */
    fun sent(fromGuest: Boolean)

    companion object {
        val NONE =
            object : ChatMessageCounter {
                override fun sent(fromGuest: Boolean) = Unit
            }
    }
}
