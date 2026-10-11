package com.diid.stayflow.chatbot.adapter.outbound.llm

import org.springframework.ai.chat.prompt.PromptTemplate
import org.springframework.ai.template.st.StTemplateRenderer

/** Fills `<name>` placeholders; `{` stays literal because prompts show JSON and `{{alias}}` examples. */
object SpringAiPromptRenderer {
    private val renderer =
        StTemplateRenderer
            .builder()
            .startDelimiterToken('<')
            .endDelimiterToken('>')
            .build()

    fun render(
        template: String,
        values: Map<String, Any>,
    ): String =
        PromptTemplate
            .builder()
            .template(template)
            .renderer(renderer)
            .build()
            .render(values)
}
