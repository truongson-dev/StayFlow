package com.diid.stayflow.configuration.adapter.outbound.persistence

import com.diid.stayflow.configuration.adapter.outbound.persistence.entity.BusinessPolicyJpaEntity
import com.diid.stayflow.configuration.adapter.outbound.persistence.entity.SystemFlagJpaEntity
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.model.BusinessPolicy
import com.diid.stayflow.configuration.domain.model.BusinessPolicyKey
import com.diid.stayflow.configuration.domain.model.BusinessPolicyValue
import com.diid.stayflow.configuration.domain.model.ConfigurationKind
import com.diid.stayflow.configuration.domain.model.SystemFlag
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationSnapshot
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.persistence.EntityManager
import java.time.Instant

class JpaConfigurationRepository(
    private val entityManager: EntityManager,
    private val json: ObjectMapper,
) : ConfigurationRepository {
    override fun snapshot(accommodationId: String): ConfigurationSnapshot {
        // One statement means READ COMMITTED cannot mix versions of policies and flag.
        val rows =
            entityManager
                .createNativeQuery(
                    """
                    select 'policy', id, key, cast(value as text), created_at, updated_at
                    from business_policies where accommodation_id=:scope and key in (:policyKeys)
                    union all
                    select 'flag', id, key, cast(enabled as text), created_at, updated_at
                    from system_flags where accommodation_id=:scope and key=:flagKey
                    """.trimIndent(),
                ).setParameter("scope", accommodationId)
                .setParameter("policyKeys", ConfigurationKind.BUSINESS_POLICY.keys)
                .setParameter("flagKey", ConfigurationKind.REMINDER_ENABLED_KEY)
                .resultList
        val policies = mutableListOf<BusinessPolicy>()
        var flag: SystemFlag? = null
        for (raw in rows) {
            val row = raw as Array<*>
            val created = timestamp(row[4])
            val updated = timestamp(row[5])
            if (row[0] == "policy") {
                val key = row[2].toString()
                policies +=
                    BusinessPolicy.rehydrate(row[1].toString(), accommodationId, key, stored(key, row[3].toString()), created, updated)
            } else {
                flag =
                    SystemFlag.rehydrate(
                        row[1].toString(),
                        accommodationId,
                        row[2].toString(),
                        row[3].toString().toBooleanStrict(),
                        created,
                        updated,
                    )
            }
        }
        return ConfigurationSnapshot(policies, flag)
    }

    /** A stored value that no longer satisfies its catalog rules is a storage fault, never a client error or a default. */
    private fun stored(
        key: String,
        text: String,
    ): BusinessPolicyValue {
        val value = json.readTree(text)
        check(value.isObject) { "Invalid stored policy shape for $key" }
        return try {
            checkNotNull(BusinessPolicyKey.find(key)).parse(fields(value))
        } catch (failure: ConfigurationFailure) {
            throw IllegalStateException("Invalid stored policy value for $key", failure)
        }
    }

    private fun fields(node: JsonNode): Map<String, Any?> =
        node.fieldNames().asSequence().associateWithTo(LinkedHashMap()) { name ->
            val field = node[name]
            decoded(field)
        }

    private fun decoded(field: JsonNode): Any? =
        when {
            field.isNull -> null
            field.isBoolean -> field.booleanValue()
            field.isTextual -> field.textValue()
            field.isIntegralNumber && field.canConvertToInt() -> field.intValue()
            field.isIntegralNumber && field.canConvertToLong() -> field.longValue()
            field.isObject -> fields(field)
            field.isArray -> field.map(::decoded)
            else -> field // Decimal/unsupported values remain nodes and fail typed validation.
        }

    private fun timestamp(value: Any?): Instant =
        when (value) {
            is Instant -> value
            is java.time.OffsetDateTime -> value.toInstant()
            is java.sql.Timestamp -> value.toInstant()
            else -> error("Unsupported configuration timestamp type")
        }

    override fun save(policy: BusinessPolicy) {
        entityManager.merge(
            BusinessPolicyJpaEntity(
                policy.id,
                policy.accommodationId,
                policy.key,
                json.writeValueAsString(policy.value.fields()),
                policy.createdAt,
                policy.updatedAt,
            ),
        )
        entityManager.flush()
    }

    override fun save(flag: SystemFlag) {
        entityManager.merge(SystemFlagJpaEntity(flag.id, flag.accommodationId, flag.key, flag.enabled, flag.createdAt, flag.updatedAt))
        entityManager.flush()
    }

    override fun delete(policy: BusinessPolicy) {
        entityManager.remove(entityManager.find(BusinessPolicyJpaEntity::class.java, policy.id))
        entityManager.flush()
    }

    override fun delete(flag: SystemFlag) {
        entityManager.remove(entityManager.find(SystemFlagJpaEntity::class.java, flag.id))
        entityManager.flush()
    }
}
