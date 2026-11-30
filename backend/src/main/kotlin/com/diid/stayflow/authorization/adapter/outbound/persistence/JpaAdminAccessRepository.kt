package com.diid.stayflow.authorization.adapter.outbound.persistence

import com.diid.stayflow.authorization.adapter.outbound.persistence.mapper.AdminAccessPersistenceMapper
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AdminAccess
import com.diid.stayflow.authorization.domain.model.AdminAccessChange
import com.diid.stayflow.authorization.domain.model.AdminActor
import com.diid.stayflow.authorization.domain.model.AdminActorType
import com.diid.stayflow.authorization.domain.model.AdminPermission
import com.diid.stayflow.authorization.domain.model.AdminPermissionTemplate
import com.diid.stayflow.authorization.domain.port.outbound.AdminAccessRepository
import jakarta.persistence.EntityManager
import java.time.Instant

class JpaAdminAccessRepository(
    private val em: EntityManager,
    private val mapper: AdminAccessPersistenceMapper,
) : AdminAccessRepository {
    private val accessSelect = """select a.account_id,a.admin_id,a.agency_id,a.revision,a.created_at,a.updated_at,
        cast(coalesce((select jsonb_agg(p.permission_code order by p.permission_code) from admin_account_permissions p where p.account_id=a.account_id),'[]'::jsonb) as text) from admin_account_access a """
    private val templateSelect = """select t.code,t.name,t.description,t.is_active,t.revision,t.created_at,t.updated_at,
        cast(coalesce((select jsonb_agg(p.permission_code order by p.permission_code) from admin_permission_template_permissions p where p.template_code=t.code),'[]'::jsonb) as text) from admin_permission_templates t """

    override fun catalog(): List<AdminPermission> =
        em
            .createNativeQuery(
                "select code,domain_code,name,description,is_active from admin_permissions order by domain_code,code",
            ).resultList
            .map {
                val r = it as Array<*>
                AdminPermission(r[0].toString(), r[1].toString(), r[2].toString(), r[3]?.toString(), r[4] as Boolean)
            }

    override fun find(
        actor: AdminActor,
        lock: Boolean,
    ): AdminAccess? {
        val field = if (actor.type == AdminActorType.ADMIN) "admin_id" else "agency_id"
        return em
            .createNativeQuery(
                accessSelect + "where a.$field=:id" + (if (lock) " for update of a" else ""),
            ).setParameter("id", actor.id)
            .resultList
            .firstOrNull()
            ?.let {
                mapper.access(it as Array<*>)
            }
    }

    override fun find(
        accountId: String,
        lock: Boolean,
    ): AdminAccess? =
        em
            .createNativeQuery(
                accessSelect + "where a.account_id=:id" + (if (lock) " for update of a" else ""),
            ).setParameter("id", accountId)
            .resultList
            .firstOrNull()
            ?.let {
                mapper.access(it as Array<*>)
            }

    override fun initialize(
        actor: AdminActor,
        now: Instant,
        templateCode: String,
    ): AdminAccess {
        val id = actor.type.name.lowercase() + ":" + actor.id
        val inserted =
            em
                .createNativeQuery(
                    "insert into admin_account_access(account_id,admin_id,agency_id,created_at," +
                        "updated_at) values (:id,:admin,:agency,:now,:now) on conflict do nothing",
                ).setParameter("id", id)
                .setParameter(
                    "admin",
                    if (actor.type ==
                        AdminActorType.ADMIN
                    ) {
                        actor.id
                    } else {
                        null
                    },
                ).setParameter(
                    "agency",
                    if (actor.type ==
                        AdminActorType.AGENCY
                    ) {
                        actor.id
                    } else {
                        null
                    },
                ).setParameter("now", now)
                .executeUpdate()
        if (inserted == 1 &&
            actor.type == AdminActorType.AGENCY
        ) {
            em
                .createNativeQuery(
                    "insert into admin_account_permissions select :id,permission_code from " +
                        "admin_permission_template_permissions where template_code=:template",
                ).setParameter("id", id)
                .setParameter("template", templateCode)
                .executeUpdate()
        }
        return find(actor)!!
    }

    override fun list(
        offset: Int,
        limit: Int,
    ) = em.createNativeQuery(accessSelect + "order by a.account_id").setFirstResult(offset).setMaxResults(limit).resultList.map {
        mapper.access(it as Array<*>)
    }

    override fun save(
        access: AdminAccess,
        expectedRevision: Long,
    ) {
        val count =
            em
                .createNativeQuery(
                    "update admin_account_access set revision=:revision,updated_at=:now where account_id=:id and revision=:expected",
                ).setParameter(
                    "revision",
                    access.revision,
                ).setParameter(
                    "now",
                    access.updatedAt,
                ).setParameter("id", access.accountId)
                .setParameter("expected", expectedRevision)
                .executeUpdate()
        if (count != 1) throw AuthorizationFailure("ADMIN_ACCESS_REVISION_CONFLICT", AuthorizationFailureKind.CONFLICT)
        em
            .createNativeQuery(
                "delete from admin_account_permissions where account_id=:id",
            ).setParameter("id", access.accountId)
            .executeUpdate()
        access.permissionCodes.sorted().forEach { code ->
            em
                .createNativeQuery(
                    "insert into admin_account_permissions(account_id,permission_code) values (:id,:code)",
                ).setParameter("id", access.accountId)
                .setParameter("code", code)
                .executeUpdate()
        }
    }

    override fun append(change: AdminAccessChange) {
        em
            .createNativeQuery(
                "insert into admin_access_changes(id,actor_account_id,target_account_id,action," +
                    "before_state,after_state,revision,occurred_at) values (:id,:actor,:target,:action," +
                    "cast(:before as jsonb),cast(:after as jsonb),:revision,:now)",
            ).setParameter(
                "id",
                change.id,
            ).setParameter(
                "actor",
                change.actorAccountId,
            ).setParameter(
                "target",
                change.targetAccountId,
            ).setParameter(
                "action",
                change.action,
            ).setParameter(
                "before",
                mapper.json(change.before),
            ).setParameter(
                "after",
                mapper.json(change.after),
            ).setParameter("revision", change.revision)
            .setParameter("now", change.occurredAt)
            .executeUpdate()
    }

    override fun history(
        accountId: String,
        offset: Int,
        limit: Int,
    ) = em
        .createNativeQuery(
            "select id,actor_account_id,target_account_id,action,cast(before_state as text)," +
                "cast(after_state as text),revision,occurred_at from admin_access_changes where " +
                "target_account_id=:id order by revision desc",
        ).setParameter("id", accountId)
        .setFirstResult(offset)
        .setMaxResults(limit)
        .resultList
        .map { mapper.change(it as Array<*>) }

    override fun templates() = em.createNativeQuery(templateSelect + "order by t.code").resultList.map { mapper.template(it as Array<*>) }

    override fun template(
        code: String,
        lock: Boolean,
    ) = em
        .createNativeQuery(
            templateSelect + "where t.code=:code" + (if (lock) " for update of t" else ""),
        ).setParameter("code", code)
        .resultList
        .firstOrNull()
        ?.let {
            mapper.template(it as Array<*>)
        }

    override fun saveTemplate(
        template: AdminPermissionTemplate,
        expectedRevision: Long?,
    ) {
        val query =
            if (expectedRevision ==
                null
            ) {
                em.createNativeQuery(
                    "insert into admin_permission_templates(code,name,description,is_active,revision," +
                        "created_at,updated_at) values (:code,:name,:description,:active,:revision,:now,:now) " +
                        "on conflict do nothing",
                )
            } else {
                em
                    .createNativeQuery(
                        "update admin_permission_templates set name=:name,description=:description," +
                            "is_active=:active,revision=:revision,updated_at=:now where code=:code and " +
                            "revision=:expected",
                    ).setParameter("expected", expectedRevision)
            }
        val count =
            query
                .setParameter(
                    "code",
                    template.code,
                ).setParameter(
                    "name",
                    template.name,
                ).setParameter(
                    "description",
                    template.description,
                ).setParameter(
                    "active",
                    template.active,
                ).setParameter("revision", template.revision)
                .setParameter("now", template.updatedAt)
                .executeUpdate()
        if (count != 1) throw AuthorizationFailure("TEMPLATE_REVISION_CONFLICT", AuthorizationFailureKind.CONFLICT)
        em
            .createNativeQuery(
                "delete from admin_permission_template_permissions where template_code=:code",
            ).setParameter("code", template.code)
            .executeUpdate()
        template.permissionCodes.sorted().forEach { code ->
            em
                .createNativeQuery(
                    "insert into admin_permission_template_permissions(template_code,permission_code) values (:template,:code)",
                ).setParameter("template", template.code)
                .setParameter("code", code)
                .executeUpdate()
        }
    }
}
