package com.diid.stayflow.chatbot.application.service

/** V1 execution limits. Units are explicit; byte reservations are not tokenizer estimates. */
object ChatLimits {
    // Input and bounded conversational context.
    const val INPUT_MAX_CHARS = 4_000
    const val TITLE_MAX_CHARS = 80
    const val SHORT_CONTEXT_MESSAGES = 4
    const val SHORT_CONTEXT_MESSAGE_CHARS = 1_200
    const val COMPACT_TRIGGER_CHARS = 16_000
    const val COMPACT_TRIGGER_MESSAGES = 16
    const val COMPACT_KEEP_MESSAGES = 8

    // Completion budgets per model call, not targets for response length.
    const val CLASSIFIER_OUTPUT_TOKENS = 128
    const val SHORT_REPLY_OUTPUT_TOKENS = 384
    const val COMPACT_OUTPUT_TOKENS = 768
    const val AGENT_OUTPUT_TOKENS = 2_400

    // Bound tool work; the last model round is answer-only.
    const val AGENT_MAX_ROUNDS = 4
    const val TOOL_CALLS_PER_ROUND = 2
    const val TOOL_CALLS_PER_REQUEST = 6
    const val MODEL_CONTEXT_MAX_BYTES = 80_000
    const val QUOTA_RESERVE_MARGIN = 2_048

    // Wire/safety limits are deliberately larger than normal concise replies.
    const val SHORT_REPLY_MAX_CHARS = 900
    const val ANSWER_MAX_CHARS = 8_000
    const val MODEL_JSON_MAX_CHARS = 12_000
    const val MAX_SOURCES = 12
    const val TOOL_ARGUMENTS_MAX_CHARS = 1_000
    const val TOOL_ARGUMENTS_MAX_FIELDS = 4
    const val MODEL_TIMEOUT_SECONDS = 45L
    const val MODEL_RETRIES = 0
}
