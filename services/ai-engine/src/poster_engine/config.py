from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="POSTER_ENGINE_", extra="ignore")

    host: str = "127.0.0.1"
    port: int = 8765
    token: str | None = None
    environment: str = "development"


settings = Settings()
