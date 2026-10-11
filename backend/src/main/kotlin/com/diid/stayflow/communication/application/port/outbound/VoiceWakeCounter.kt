package com.diid.stayflow.communication.application.port.outbound

/** Operational count of the Apple push-to-talk wake-ups sent for a voice transmission, one per target device. Recording never fails the signal. */
fun interface VoiceWakeCounter {
    fun sent(delivered: Boolean)

    companion object {
        val NONE = VoiceWakeCounter {}
    }
}
