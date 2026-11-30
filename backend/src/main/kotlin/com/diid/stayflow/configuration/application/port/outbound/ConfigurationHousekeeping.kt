package com.diid.stayflow.configuration.application.port.outbound

fun interface ConfigurationHousekeeping {
    fun hasInspector(accommodationId: String): Boolean
}
