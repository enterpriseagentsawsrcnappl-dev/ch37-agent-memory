"""Model adapter. The agent only needs `summarize`, so tests run offline.

OfflineModel is deterministic (first sentence, truncated) and is the default.
BedrockModel calls Amazon Bedrock through the Converse API when MEMORY_MODEL_PROVIDER=bedrock,
with a bounded timeout and retries. It is not used in tests.
"""

from __future__ import annotations

from typing import Protocol

from app.config import Settings

SUMMARY_CHARS = 200


class ChatModel(Protocol):
    name: str

    def summarize(self, text: str) -> str: ...


class OfflineModel:
    name = "offline-rules-v1"

    def summarize(self, text: str) -> str:
        first = text.strip().split(".")[0]
        return first[:SUMMARY_CHARS]


class BedrockModel:
    name = "bedrock"

    def __init__(self, settings: Settings) -> None:
        import boto3
        from botocore.config import Config

        cfg = Config(connect_timeout=settings.aws_timeout_seconds, read_timeout=settings.aws_timeout_seconds,
                     retries={"max_attempts": settings.aws_max_attempts, "mode": "standard"})
        self._client = boto3.client("bedrock-runtime", region_name=settings.aws_region, config=cfg)
        self._model_id = settings.bedrock_model_id

    def summarize(self, text: str) -> str:
        resp = self._client.converse(
            modelId=self._model_id,
            messages=[{"role": "user", "content": [{"text": "Summarise this in one sentence, no personal data:\n\n" + text}]}],
            inferenceConfig={"maxTokens": 80, "temperature": 0},
        )
        return resp["output"]["message"]["content"][0]["text"].strip()[:SUMMARY_CHARS]


def build_model(settings: Settings) -> ChatModel:
    if settings.model_provider == "bedrock":
        return BedrockModel(settings)
    return OfflineModel()
