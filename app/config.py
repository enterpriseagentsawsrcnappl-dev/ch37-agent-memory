"""Runtime settings, read from environment variables (12-factor). No secrets are defaulted."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="MEMORY_", extra="ignore")

    database_url: str | None = None           # None: in-memory stores (tests, quick demo)
    model_provider: str = "offline"           # "offline" or "bedrock"
    bedrock_model_id: str = "anthropic.claude-3-5-haiku-20241022-v1:0"
    aws_region: str = "us-east-1"
    aws_timeout_seconds: float = 5.0          # bounded timeouts for every AWS call
    aws_max_attempts: int = 3                 # bounded retries (standard retry mode)
    dynamodb_table: str | None = None         # set to use DynamoDB (TTL) for the three tiers
    episodic_archive_bucket: str | None = None  # set to archive episodic items in S3
    kms_key_id: str | None = None             # customer-managed KMS key for DynamoDB and S3
    recall_budget_chars: int = 600            # size budget for one recall response
    retention_days_short_term: int = 1
    retention_days_long_term: int = 365
    retention_days_episodic: int = 90


@lru_cache
def get_settings() -> Settings:
    return Settings()
