package com.diid.stayflow.configuration.adapter.inbound.web.request

import com.diid.stayflow.configuration.domain.exception.invalid
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JsonDeserializer

class PublishAppReleaseRequestDeserializer : JsonDeserializer<PublishAppReleaseRequest>() {
    override fun getNullValue(context: DeserializationContext): PublishAppReleaseRequest = invalid("Release must be an object")

    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): PublishAppReleaseRequest {
        val input = StrictConfigurationInput(parser, setOf("version", "build", "url"))
        return PublishAppReleaseRequest(input.text("version"), input.text("build"), input.optionalText("url"))
    }
}
