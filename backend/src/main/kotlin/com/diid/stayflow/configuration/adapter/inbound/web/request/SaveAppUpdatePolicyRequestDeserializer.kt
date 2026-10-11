package com.diid.stayflow.configuration.adapter.inbound.web.request

import com.diid.stayflow.configuration.domain.exception.invalid
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JsonDeserializer

class SaveAppUpdatePolicyRequestDeserializer : JsonDeserializer<SaveAppUpdatePolicyRequest>() {
    override fun getNullValue(context: DeserializationContext): SaveAppUpdatePolicyRequest = invalid("Update policy must be an object")

    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): SaveAppUpdatePolicyRequest {
        val input = StrictConfigurationInput(parser, setOf("version", "build", "notes", "published", "expectedRevision"))
        return SaveAppUpdatePolicyRequest(
            input.text("version"),
            input.text("build"),
            input.text("notes", allowBlank = true),
            input.boolean("published"),
            input.integer("expectedRevision"),
        )
    }
}
