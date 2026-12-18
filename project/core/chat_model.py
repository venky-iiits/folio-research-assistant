"""Shared provider selection for the original assistant and research workspace."""

import config


def create_chat_model(**options):
    if config.LLM_MODEL.startswith("gemini"):
        from langchain_google_genai import ChatGoogleGenerativeAI

        return ChatGoogleGenerativeAI(
            model=config.LLM_MODEL, temperature=config.LLM_TEMPERATURE, **options
        )
    from langchain_ollama import ChatOllama

    return ChatOllama(
        model=config.LLM_MODEL,
        temperature=config.LLM_TEMPERATURE,
        seed=config.LLM_SEED,
        **options,
    )
