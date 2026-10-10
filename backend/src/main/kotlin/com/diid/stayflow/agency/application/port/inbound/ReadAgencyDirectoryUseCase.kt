package com.diid.stayflow.agency.application.port.inbound

/** Internal directory for other contexts: display names by organization id; unknown ids are left out. */
interface ReadAgencyDirectoryUseCase {
    fun list(
        offset: Int,
        limit: Int,
    ): Map<String, String>

    fun execute(ids: Set<String>): Map<String, String>
}
