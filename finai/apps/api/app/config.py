"""Configuration management"""
import os
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings"""
    
    # Supabase
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    database_url: str = ""
    
    # OpenAI
    openai_api_key: str = ""
    
    # Stripe
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    
    # Storage
    file_bucket: str = "statements"
    
    # Security
    jwt_secret: str = "change_me"
    
    # CORS
    cors_origins: str = "http://localhost:3000"
    
    model_config = SettingsConfigDict(
        env_file=[
            ".env",  # Look in current directory (apps/api)
            "../.env",  # Look in parent directory (finai root)
            "../../.env",  # Look in project root
        ],
        case_sensitive=False,
        extra="ignore"
    )


@lru_cache()
def get_settings() -> Settings:
    """Get cached settings instance"""
    return Settings()

