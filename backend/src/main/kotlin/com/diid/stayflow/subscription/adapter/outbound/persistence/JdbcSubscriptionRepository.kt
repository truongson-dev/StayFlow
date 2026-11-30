package com.diid.stayflow.subscription.adapter.outbound.persistence

import com.diid.stayflow.subscription.domain.exception.conflict
import com.diid.stayflow.subscription.domain.model.PaymentQr
import com.diid.stayflow.subscription.domain.model.SubscriptionOperation
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan
import com.diid.stayflow.subscription.domain.model.SubscriptionPlanPrice
import com.diid.stayflow.subscription.domain.model.SubscriptionRequest
import com.diid.stayflow.subscription.domain.model.SubscriptionRequestStatus
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp

class JdbcSubscriptionRepository(
    private val jdbc: JdbcTemplate,
) : SubscriptionRepository {
    override fun lockCapacity() {
        jdbc.execute("select pg_advisory_xact_lock(hashtextextended('stayflow-subscription-assignment',0))")
    }

    override fun catalog(): List<SubscriptionPlan> =
        jdbc.query("select * from subscription_plan_versions where is_current=true order by room_limit nulls last,plan_code", { row, _ ->
            val id = row.getString("id")
            val prices =
                jdbc.query(
                    "select months,amount,discount_bps from subscription_plan_prices where plan_version_id=? order by months",
                    { price, _ ->
                        SubscriptionPlanPrice(
                            price.getInt("months"),
                            price.getLong("amount"),
                            price.getObject("discount_bps", Integer::class.java)?.toInt(),
                        )
                    },
                    id,
                )
            SubscriptionPlan(
                id,
                row.getString("plan_code"),
                row.getString("name"),
                row.getObject("property_limit", Integer::class.java)?.toInt(),
                row.getObject("room_limit", Integer::class.java)?.toInt(),
                row.getObject("staff_limit", Integer::class.java)?.toInt(),
                prices,
                row.getString("description"),
                jdbc
                    .queryForList(
                        "select permission_code from subscription_plan_entitlements where plan_version_id=?",
                        String::class.java,
                        id,
                    ).filterNotNull()
                    .toSet(),
                row.getInt("revision"),
                row.getBoolean("available"),
                row.getString("kind"),
                jdbc
                    .queryForList(
                        "select component_code from subscription_plan_components where plan_version_id=?",
                        String::class.java,
                        id,
                    ).filterNotNull()
                    .toSet(),
            )
        })

    override fun savePlan(
        plan: SubscriptionPlan,
        expectedVersionId: String?,
        actorId: String,
    ) {
        // The plan identity row serializes concurrent creates/edits without rewriting historical prices or grants.
        jdbc.update("insert into subscription_plans(code) values (?) on conflict do nothing", plan.code)
        jdbc.queryForObject("select code from subscription_plans where code=? for update", String::class.java, plan.code)
        val current =
            jdbc
                .queryForList(
                    "select id from subscription_plan_versions where plan_code=? and is_current",
                    String::class.java,
                    plan.code,
                ).singleOrNull()
        if (current != expectedVersionId) conflict("SUBSCRIPTION_PLAN_CHANGED", "Plan changed; reload before editing")
        jdbc.update("update subscription_plan_versions set is_current=false where plan_code=? and is_current", plan.code)
        jdbc.update(
            """insert into subscription_plan_versions(id,plan_code,name,property_limit,room_limit,staff_limit,description,revision,available,created_by,kind)
            values (?,?,?,?,?,?,?,?,?,?,?)""",
            plan.versionId,
            plan.code,
            plan.name,
            plan.propertyLimit,
            plan.roomLimit,
            plan.staffLimit,
            plan.description,
            plan.revision,
            plan.available,
            actorId,
            plan.kind,
        )
        plan.componentCodes.forEach {
            jdbc.update("insert into subscription_plan_components(plan_version_id,component_code) values (?,?)", plan.versionId, it)
        }
        plan.prices.forEach {
            jdbc.update(
                "insert into subscription_plan_prices(plan_version_id,months,amount,discount_bps) values (?,?,?,?)",
                plan.versionId,
                it.months,
                it.amount,
                it.discountBps,
            )
        }
        plan.permissionCodes.forEach {
            jdbc.update("insert into subscription_plan_entitlements(plan_version_id,permission_code) values (?,?)", plan.versionId, it)
        }
    }

    override fun subscriptions(ownerId: String?) =
        jdbc.query(
            "select * from owner_subscriptions where (?::text is null or owner_id=?) order by updated_at desc,id",
            { row, _ -> subscription(row) },
            ownerId,
            ownerId,
        )

    override fun subscription(id: String) =
        jdbc.query("select * from owner_subscriptions where id=?", { row, _ -> subscription(row) }, id).singleOrNull()

    override fun subscriptionOfOwner(ownerId: String) =
        jdbc.query("select * from owner_subscriptions where owner_id=?", { row, _ -> subscription(row) }, ownerId).singleOrNull()

    override fun subscriptionForProperty(accommodationId: String) =
        jdbc
            .query(
                "select s.* from owner_subscriptions s join subscription_properties p on p.subscription_id=s.id where p.accommodation_id=?",
                { row, _ -> subscription(row) },
                accommodationId,
            ).singleOrNull()

    private fun subscription(row: java.sql.ResultSet): com.diid.stayflow.subscription.domain.model.OwnerSubscription {
        val quantities = optionQuantities("subscription_selected_options", "subscription_id", row.getString("id"))
        return com.diid.stayflow.subscription.domain.model.OwnerSubscription(
            row.getString("id"),
            row.getString("owner_id"),
            row.getString("plan_code"),
            row.getString("revision"),
            jdbc
                .queryForList(
                    "select accommodation_id from subscription_properties where subscription_id=? order by accommodation_id",
                    String::class.java,
                    row.getString("id"),
                ).filterNotNull()
                .toSet(),
            row.getObject("contract_property_limit", Integer::class.java)?.toInt(),
            row.getObject("contract_room_limit", Integer::class.java)?.toInt(),
            row.getObject("contract_staff_limit", Integer::class.java)?.toInt(),
            row.getString("updated_by"),
            row.getTimestamp("updated_at").toInstant(),
            row.getBoolean("configured"),
            quantities.keys,
            row.getInt("months"),
            row.getObject("agreed_amount", java.lang.Long::class.java)?.toLong(),
            row.getString("actor_type"),
            row.getTimestamp("starts_at").toInstant(),
            row.getTimestamp("expires_at").toInstant(),
            quantities,
        )
    }

    override fun onlyAutomaticCoverageSince(
        subscriptionId: String,
        revision: String,
    ) = jdbc.queryForObject(
        """with recursive coverage(revision, previous_revision, actor_id) as (
                select h.snapshot->>'revision', h.snapshot->>'previousRevision', h.actor_id
                from subscription_assignment_history h join owner_subscriptions s on s.id=h.subscription_id
                where s.id=? and h.snapshot->>'revision'=s.revision
                union
                select h.snapshot->>'revision', h.snapshot->>'previousRevision', h.actor_id
                from subscription_assignment_history h join coverage c on h.snapshot->>'revision'=c.previous_revision
                where h.subscription_id=? and c.actor_id=? and c.revision<>?
            ) select exists(select 1 from coverage where revision=?)""",
        Boolean::class.java,
        subscriptionId,
        subscriptionId,
        com.diid.stayflow.subscription.domain.model.OwnerSubscription.SYSTEM_ACTOR,
        revision,
        revision,
    ) == true

    override fun saveSubscription(
        subscription: com.diid.stayflow.subscription.domain.model.OwnerSubscription,
        expectedRevision: String?,
    ) {
        lockCapacity()
        val current =
            jdbc
                .queryForList(
                    "select revision from owner_subscriptions where id=? and owner_id=?",
                    String::class.java,
                    subscription.id,
                    subscription.ownerId,
                ).singleOrNull()
        if (current != expectedRevision) conflict("SUBSCRIPTION_CHANGED", "Subscription changed; reload")
        if (current == null) {
            jdbc.update(
                """insert into owner_subscriptions(id,owner_id,plan_code,revision,contract_property_limit,contract_room_limit,contract_staff_limit,updated_by,updated_at,starts_at,expires_at)
            values (?,?,?,?,?,?,?,?,?,?,?)""",
                subscription.id,
                subscription.ownerId,
                subscription.planCode,
                subscription.revision,
                subscription.contractPropertyLimit,
                subscription.contractRoomLimit,
                subscription.contractStaffLimit,
                subscription.updatedBy,
                Timestamp.from(subscription.updatedAt),
                Timestamp.from(subscription.startsAt),
                Timestamp.from(subscription.expiresAt),
            )
        } else {
            jdbc.update(
                """update owner_subscriptions set plan_code=?,revision=?,contract_property_limit=?,contract_room_limit=?,contract_staff_limit=?,updated_by=?,updated_at=? where id=?""",
                subscription.planCode,
                subscription.revision,
                subscription.contractPropertyLimit,
                subscription.contractRoomLimit,
                subscription.contractStaffLimit,
                subscription.updatedBy,
                Timestamp.from(subscription.updatedAt),
                subscription.id,
            )
        }
        jdbc.update(
            "update owner_subscriptions set configured=?,months=?,agreed_amount=?,actor_type=?,starts_at=?,expires_at=? where id=?",
            subscription.configured,
            subscription.months,
            subscription.agreedAmount,
            subscription.actorType,
            Timestamp.from(subscription.startsAt),
            Timestamp.from(subscription.expiresAt),
            subscription.id,
        )
        jdbc.update("delete from subscription_selected_options where subscription_id=?", subscription.id)
        subscription.optionCodes.forEach {
            jdbc.update(
                "insert into subscription_selected_options(subscription_id,option_code,quantity) values (?,?,?)",
                subscription.id,
                it,
                subscription.optionQuantities[it] ?: 1,
            )
        }
        jdbc.update("delete from subscription_properties where subscription_id=?", subscription.id)
        subscription.accommodationIds.forEach {
            jdbc.update("insert into subscription_properties(accommodation_id,subscription_id) values (?,?)", it, subscription.id)
        }
        jdbc.update(
            """insert into subscription_assignment_history(id,subscription_id,actor_id,snapshot,occurred_at)
            select ?,s.id,?,to_jsonb(s)||jsonb_build_object('previousRevision',?::text,'accommodationIds',(select jsonb_agg(accommodation_id order by accommodation_id) from subscription_properties where subscription_id=s.id),'optionCodes',(select jsonb_agg(option_code order by option_code) from subscription_selected_options where subscription_id=s.id),'optionQuantities',coalesce((select jsonb_object_agg(option_code,quantity) from subscription_selected_options where subscription_id=s.id),'{}'::jsonb)),?
            from owner_subscriptions s where s.id=?""",
            java.util.UUID
                .randomUUID()
                .toString(),
            subscription.updatedBy,
            expectedRevision,
            Timestamp.from(subscription.updatedAt),
            subscription.id,
        )
    }

    override fun expiringSubscriptions(
        after: java.time.Instant,
        until: java.time.Instant,
        limit: Int,
    ) = jdbc.query(
        """select * from owner_subscriptions where expires_at>? and expires_at<=?
            and expiry_reminded_for is distinct from expires_at order by expires_at,id limit ?""",
        { row, _ -> subscription(row) },
        Timestamp.from(after),
        Timestamp.from(until),
        limit,
    )

    override fun endedSubscriptions(
        now: java.time.Instant,
        limit: Int,
    ) = jdbc.query(
        """select * from owner_subscriptions where expires_at<=? and expiry_locked_notified_for is distinct from expires_at
            order by expires_at,id limit ?""",
        { row, _ -> subscription(row) },
        Timestamp.from(now),
        limit,
    )

    override fun claimLockNotice(
        subscriptionId: String,
        expiresAt: java.time.Instant,
    ) = jdbc.update(
        """update owner_subscriptions set expiry_locked_notified_for=expires_at
            where id=? and expires_at=? and expiry_locked_notified_for is distinct from expires_at""",
        subscriptionId,
        Timestamp.from(expiresAt),
    ) == 1

    override fun trialGranted(ownerId: String) =
        jdbc.queryForObject("select exists(select 1 from owner_trials where owner_id=?)", Boolean::class.java, ownerId) == true

    override fun recordTrial(
        ownerId: String,
        subscriptionId: String,
        grantedAt: java.time.Instant,
    ) {
        jdbc.update(
            "insert into owner_trials(owner_id,subscription_id,granted_at) values (?,?,?)",
            ownerId,
            subscriptionId,
            Timestamp.from(grantedAt),
        )
    }

    override fun claimExpiryReminder(
        subscriptionId: String,
        expiresAt: java.time.Instant,
    ) = jdbc.update(
        """update owner_subscriptions set expiry_reminded_for=expires_at
            where id=? and expires_at=? and expiry_reminded_for is distinct from expires_at""",
        subscriptionId,
        Timestamp.from(expiresAt),
    ) == 1

    override fun request(id: String) =
        jdbc.query("select * from subscription_requests where id=?", { row, _ -> request(row) }, id).singleOrNull()

    override fun requests(
        ownerId: String?,
        agencyId: String?,
        accommodationIds: Set<String>?,
        status: SubscriptionRequestStatus?,
        offset: Int,
        limit: Int,
    ) = jdbc.query(
        """select r.* from subscription_requests r
            where (?::text is null or r.owner_id=?) and (?::text is null or r.agency_id=?) and (?::text is null or r.status=?)
            and (?::boolean or not exists(select 1 from subscription_request_properties p
                where p.request_id=r.id and not (p.accommodation_id = any(?::text[]))))
            order by r.created_at desc,r.id offset ? limit ?""",
        { row, _ -> request(row) },
        ownerId,
        ownerId,
        agencyId,
        agencyId,
        status?.name,
        status?.name,
        accommodationIds == null,
        (accommodationIds ?: emptySet()).toTypedArray(),
        offset,
        limit,
    )

    override fun requestIds(
        agencyId: String,
        accommodationIds: Set<String>,
    ): Set<String> =
        jdbc
            .query(
                """select r.id from subscription_requests r where r.agency_id=?
                and not exists(select 1 from subscription_request_properties p
                    where p.request_id=r.id and not (p.accommodation_id = any(?::text[])))""",
                { row, _ -> row.getString("id") },
                agencyId,
                accommodationIds.toTypedArray(),
            ).toSet()

    override fun openRequestCovers(accommodationIds: Set<String>) =
        jdbc.queryForObject(
            "select exists(select 1 from subscription_request_properties where is_open and accommodation_id = any(?::text[]))",
            Boolean::class.java,
            accommodationIds.toTypedArray(),
        ) == true

    override fun saveRequest(
        request: SubscriptionRequest,
        expectedRevision: String?,
    ) {
        val count =
            if (expectedRevision == null) {
                jdbc
                    .update(
                        """insert into subscription_requests(id,owner_id,agency_id,subscription_id,subscription_revision,operation,plan_code,months,
                    quoted_amount,status,revision,created_by,created_at,updated_at) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?) on conflict do nothing""",
                        request.id,
                        request.ownerId,
                        request.agencyId,
                        request.subscriptionId,
                        request.subscriptionRevision,
                        request.operation.name,
                        request.planCode,
                        request.months,
                        request.quotedAmount,
                        request.status.name,
                        request.revision,
                        request.createdBy,
                        Timestamp.from(request.createdAt),
                        Timestamp.from(request.updatedAt),
                    ).also { inserted ->
                        if (inserted == 1) {
                            request.optionCodes.forEach {
                                jdbc.update(
                                    "insert into subscription_request_options(request_id,option_code,quantity) values (?,?,?)",
                                    request.id,
                                    it,
                                    request.optionQuantities[it] ?: 1,
                                )
                            }
                            request.accommodationIds.forEach {
                                jdbc.update(
                                    "insert into subscription_request_properties(request_id,accommodation_id,is_open) values (?,?,true)",
                                    request.id,
                                    it,
                                )
                            }
                        }
                    }
            } else {
                jdbc
                    .update(
                        """update subscription_requests set status=?,revision=?,updated_at=?,forwarded_by=?,forwarded_at=?,forward_note=?,
                    decided_by=?,decided_at=?,reject_reason=?,agreed_amount=? where id=? and revision=?""",
                        request.status.name,
                        request.revision,
                        Timestamp.from(request.updatedAt),
                        request.forwardedBy,
                        request.forwardedAt?.let(Timestamp::from),
                        request.forwardNote,
                        request.decidedBy,
                        request.decidedAt?.let(Timestamp::from),
                        request.rejectReason,
                        request.agreedAmount,
                        request.id,
                        expectedRevision,
                    ).also { updated ->
                        if (updated == 1) {
                            jdbc.update(
                                "update subscription_request_properties set is_open=? where request_id=?",
                                request.status.open,
                                request.id,
                            )
                        }
                    }
            }
        if (count != 1) conflict("SUBSCRIPTION_REQUEST_CHANGED", "Request changed; reload")
    }

    private fun request(row: java.sql.ResultSet): SubscriptionRequest {
        val id = row.getString("id")
        val quantities = optionQuantities("subscription_request_options", "request_id", id)
        return SubscriptionRequest(
            id,
            row.getString("owner_id"),
            row.getString("agency_id"),
            jdbc
                .queryForList(
                    "select accommodation_id from subscription_request_properties where request_id=? order by accommodation_id",
                    String::class.java,
                    id,
                ).filterNotNull()
                .toSet(),
            row.getString("subscription_id"),
            row.getString("subscription_revision"),
            SubscriptionOperation.valueOf(row.getString("operation")),
            row.getString("plan_code"),
            quantities.keys,
            row.getInt("months"),
            row.getLong("quoted_amount"),
            SubscriptionRequestStatus.valueOf(row.getString("status")),
            row.getString("revision"),
            row.getString("created_by"),
            row.getTimestamp("created_at").toInstant(),
            row.getTimestamp("updated_at").toInstant(),
            row.getString("forwarded_by"),
            row.getTimestamp("forwarded_at")?.toInstant(),
            row.getString("forward_note"),
            row.getString("decided_by"),
            row.getTimestamp("decided_at")?.toInstant(),
            row.getString("reject_reason"),
            row.getObject("agreed_amount", java.lang.Long::class.java)?.toLong(),
            quantities,
        )
    }

    private fun optionQuantities(
        table: String,
        column: String,
        id: String,
    ): Map<String, Int> =
        jdbc
            .query("select option_code,quantity from $table where $column=?", { row, _ ->
                row.getString("option_code") to
                    row.getInt("quantity")
            }, id)
            .toMap()

    override fun qr(scope: String): PaymentQr? =
        jdbc
            .query(
                "select * from subscription_payment_qrs where scope=?",
                { row, _ ->
                    PaymentQr(
                        row.getString("scope"),
                        row.getString("agency_id"),
                        row.getString("label"),
                        row.getBytes("image_png"),
                        row.getString("revision"),
                        row.getTimestamp("updated_at").toInstant(),
                    )
                },
                scope,
            ).singleOrNull()

    override fun saveQr(
        qr: PaymentQr,
        expectedRevision: String?,
    ) {
        val count =
            if (expectedRevision ==
                null
            ) {
                jdbc.update(
                    "insert into subscription_payment_qrs(scope,agency_id,label,image_png,revision,updated_at) values (?,?,?,?,?,?) on conflict(scope) do nothing",
                    qr.scope,
                    qr.agencyId,
                    qr.label,
                    qr.png,
                    qr.revision,
                    Timestamp.from(qr.updatedAt),
                )
            } else {
                jdbc.update(
                    "update subscription_payment_qrs set label=?,image_png=?,revision=?,updated_at=? where scope=? and revision=?",
                    qr.label,
                    qr.png,
                    qr.revision,
                    Timestamp.from(qr.updatedAt),
                    qr.scope,
                    expectedRevision,
                )
            }
        if (count != 1) changed()
    }

    override fun deleteQr(
        scope: String,
        expectedRevision: String,
    ) {
        if (jdbc.update("delete from subscription_payment_qrs where scope=? and revision=?", scope, expectedRevision) != 1) changed()
    }

    private fun changed(): Nothing = conflict("PAYMENT_QR_CHANGED", "QR changed; reload before editing")
}
