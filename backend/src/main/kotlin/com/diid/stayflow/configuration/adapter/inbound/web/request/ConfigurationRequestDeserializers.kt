package com.diid.stayflow.configuration.adapter.inbound.web.request

import com.diid.stayflow.configuration.domain.exception.invalid
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JsonDeserializer
import com.fasterxml.jackson.databind.JsonNode

/** JSON inspection stays at the HTTP decoding edge; DTOs expose only explicitly typed fields. */
internal class StrictConfigurationInput(
    parser: JsonParser,
    allowed: Set<String>,
) {
    private val body = parser.codec.readTree<JsonNode>(parser)

    init {
        if (!body.isObject || body.fieldNames().asSequence().any { it !in allowed }) invalid("Unknown or invalid configuration fields")
    }

    fun text(
        name: String,
        allowBlank: Boolean = false,
    ): String {
        val node = body[name] ?: invalid("$name is required", params = mapOf("field" to name))
        if (!node.isTextual ||
            (!allowBlank && node.textValue().isBlank())
        ) {
            invalid("$name must be a nonblank string", params = mapOf("field" to name))
        }
        return node.textValue()
    }

    /** Absent means "not supplied"; a present field must still be a nonblank string. */
    fun optionalText(name: String): String? = if (body.has(name)) text(name) else null

    fun boolean(name: String): Boolean {
        val node = body[name] ?: invalid("$name is required", params = mapOf("field" to name))
        if (!node.isBoolean) invalid("$name must be a Boolean", params = mapOf("field" to name))
        return node.booleanValue()
    }

    fun integer(name: String): Long {
        val node = body[name] ?: invalid("$name is required", params = mapOf("field" to name))
        if (!node.isIntegralNumber || !node.canConvertToLong()) invalid("$name must be an integer", params = mapOf("field" to name))
        return node.longValue()
    }

    fun enabled(): Boolean? {
        val node = body["enabled"] ?: return null
        if (!node.isBoolean) invalid("enabled must be a Boolean", params = mapOf("field" to "enabled"))
        return node.booleanValue()
    }

    /** Keeps JSON types exact so the key-specific domain parser can reject strings, fractions and overflow. */
    fun value(): ConfigurationValueRequest? {
        val node = body["value"] ?: return null
        if (!node.isObject) invalid("value must be an object", params = mapOf("field" to "value"))
        return ConfigurationValueRequest(fields(node))
    }

    private fun fields(node: JsonNode): Map<String, Any?> =
        node.fieldNames().asSequence().associateWithTo(LinkedHashMap()) { plain(node[it]) }

    private fun plain(node: JsonNode): Any? =
        when {
            node.isNull -> null
            node.isBoolean -> node.booleanValue()
            node.isTextual -> node.textValue()
            node.isIntegralNumber && node.canConvertToInt() -> node.intValue()
            node.isIntegralNumber && node.canConvertToLong() -> node.longValue()
            node.isIntegralNumber -> node.bigIntegerValue()
            node.isNumber -> node.decimalValue()
            node.isArray -> node.map(::plain)
            node.isObject -> fields(node)
            else -> node
        }
}

class ConfigurationChallengeRequestDeserializer : JsonDeserializer<ConfigurationChallengeRequest>() {
    override fun getNullValue(context: DeserializationContext): ConfigurationChallengeRequest =
        invalid("Configuration challenge body must be an object")

    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): ConfigurationChallengeRequest {
        val input = StrictConfigurationInput(parser, setOf("value", "enabled"))
        return ConfigurationChallengeRequest(input.value(), input.enabled())
    }
}

class CreateConfigurationRequestDeserializer : JsonDeserializer<CreateConfigurationRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CreateConfigurationRequest {
        val input = StrictConfigurationInput(parser, setOf("key", "value", "enabled", "challengeId", "code"))
        return CreateConfigurationRequest(input.text("key"), input.value(), input.enabled(), "", "")
    }
}

class UpdateConfigurationRequestDeserializer : JsonDeserializer<UpdateConfigurationRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): UpdateConfigurationRequest {
        val input = StrictConfigurationInput(parser, setOf("value", "enabled", "challengeId", "code"))
        return UpdateConfigurationRequest(input.value(), input.enabled(), "", "")
    }
}

class DeleteConfigurationRequestDeserializer : JsonDeserializer<DeleteConfigurationRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): DeleteConfigurationRequest {
        val input = StrictConfigurationInput(parser, setOf("challengeId", "code"))
        return DeleteConfigurationRequest("", "")
    }
}
