package com.diid.stayflow.chatbot.application.service

/** Versioned policy text is loaded by infrastructure; application logic has no resource/Spring dependency. */
data class ChatPrompts(
    val classifier: String,
    val agent: String,
    val compact: String,
    val social: String,
    val clarification: String,
    /** Fills the `<name>` placeholders of agent, social and clarification; `false` leaves an `<if(name)>` part out. */
    val render: (template: String, values: Map<String, Any>) -> String,
)
