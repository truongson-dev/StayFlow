package com.diid.stayflow.authorization.adapter.outbound.persistence.mapper
import com.diid.stayflow.authorization.domain.model.AdminAccess
import com.diid.stayflow.authorization.domain.model.AdminAccessChange
import com.diid.stayflow.authorization.domain.model.AdminActor
import com.diid.stayflow.authorization.domain.model.AdminActorType
import com.diid.stayflow.authorization.domain.model.AdminPermissionTemplate
import com.fasterxml.jackson.databind.ObjectMapper
import java.sql.Timestamp
import java.time.Instant
import java.time.OffsetDateTime

class AdminAccessPersistenceMapper(
    private val json: ObjectMapper,
) {
    fun instant(value: Any): Instant =
        when (value) {
            is Instant -> value
            is OffsetDateTime -> value.toInstant()
            is Timestamp -> value.toInstant()
            else -> Instant.parse(value.toString())
        }

    fun codes(value: Any): Set<String> = json.readTree(value.toString()).map { it.asText() }.toSet()

    fun json(codes: Set<String>): String = json.writeValueAsString(codes.sorted())

    fun access(r: Array<*>) =
        AdminAccess(
            r[0].toString(),
            if (r[1] !=
                null
            ) {
                AdminActor(AdminActorType.ADMIN, r[1].toString())
            } else {
                AdminActor(AdminActorType.AGENCY, r[2].toString())
            },
            (r[3] as Number).toLong(),
            codes(r[6]!!),
            instant(r[4]!!),
            instant(r[5]!!),
        )

    fun template(r: Array<*>) =
        AdminPermissionTemplate(
            r[0].toString(),
            r[1].toString(),
            r[2]?.toString(),
            r[3] as Boolean,
            codes(r[7]!!),
            (r[4] as Number).toLong(),
            instant(r[5]!!),
            instant(r[6]!!),
        )

    fun change(r: Array<*>) =
        AdminAccessChange(
            r[0].toString(),
            r[1].toString(),
            r[2].toString(),
            r[3].toString(),
            codes(r[4]!!),
            codes(r[5]!!),
            (r[6] as Number).toLong(),
            instant(r[7]!!),
        )
}
