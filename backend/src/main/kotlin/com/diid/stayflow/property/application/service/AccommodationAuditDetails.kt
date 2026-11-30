package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.domain.model.Accommodation

internal fun accommodationAuditDetails(
    before: Accommodation,
    after: Accommodation,
): Map<String, String> =
    buildMap {
        put("code", after.code)
        for ((prefix, value) in listOf("before" to before, "after" to after)) {
            put("$prefix.name", value.name)
            put("$prefix.code", value.code)
            put("$prefix.type", value.type)
            put("$prefix.address", value.address.orEmpty())
            put("$prefix.timeZone", value.timeZone)
            put("$prefix.pmsProfileId", value.pmsProfileId)
        }
        put("hotlineChanged", (before.hotline != after.hotline).toString())
        put("emailChanged", (before.email != after.email).toString())
    }
