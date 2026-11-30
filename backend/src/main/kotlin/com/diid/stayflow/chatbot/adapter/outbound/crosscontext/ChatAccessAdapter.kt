package com.diid.stayflow.chatbot.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.chatbot.application.port.outbound.ChatAccess
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.domain.model.ChatScope

class ChatAccessAdapter(
    private val identity: ReadCurrentIdentityUseCase,
    private val authorization: AuthorizeActionUseCase,
) : ChatAccess {
    override fun current(accommodationId: String): ChatScope {
        if (accommodationId.isBlank() || accommodationId.length > 100) throw ChatFailure("CHAT_INVALID_SCOPE", 400)
        val actor = identity.execute() ?: throw ChatFailure("CHAT_UNAUTHENTICATED", 401)
        if (actor.type !in setOf("OWNER", "STAFF")) throw ChatFailure("CHAT_FORBIDDEN", 403)
        if (actor.type == "STAFF" && actor.accommodationId != accommodationId) throw ChatFailure("CHAT_NOT_FOUND", 404)
        return ChatScope(actor.type, actor.id, accommodationId).also {
            if (!allowed(it, "chatbot.chat.use")) throw ChatFailure("CHAT_FORBIDDEN", 403)
        }
    }

    override fun allowed(
        scope: ChatScope,
        permission: String,
    ): Boolean {
        val actor = identity.execute() ?: return false
        if (actor.id != scope.actorId || actor.type != scope.actorType) return false
        return authorization
            .execute(
                AuthorizeActionQuery(
                    AuthorizationActorContext(actor.type, actor.id, actor.accommodationId),
                    permission,
                    scope.accommodationId,
                ),
            ).allowed
    }
}
