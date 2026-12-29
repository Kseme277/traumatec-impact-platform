from functools import lru_cache
from pathlib import Path

from tip_common.config import BaseServiceSettings


class Settings(BaseServiceSettings):
    service_name: str = "catalog"
    port: int = 8003
    db_schema: str = "catalog"



@lru_cache
def get_settings() -> Settings:
    return Settings()
