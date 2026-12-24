"""
Application configuration using pydantic-settings.
Loads from environment variables and .env file.
"""

import os
import re
from functools import lru_cache
from pathlib import Path
from typing import List, Literal
from uuid import UUID

from dotenv import dotenv_values
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.image_models import NANO_BANANA_MODEL

_BACKEND_ROOT = Path(__file__).resolve().parent.parent.parent
_PROJECT_ROOT = _BACKEND_ROOT.parent
_SHARED_ENV_FILENAME = ".env"
_UNSAFE_JWT_SECRET_VALUES = {
    "",
    "change-this-in-production",
    "change-this-to-a-random-secret-in-production",
}
_LOCAL_ORIGIN_MARKERS = (
    "localhost",
    "127.0.0.1",
    "0.0.0.0",
    "[::1]",
    "::1",
)


def _git_common_dir(project_root: Path) -> Path | None:
    """Return the repository's shared Git directory for any worktree."""
    dot_git = project_root / ".git"
    if dot_git.is_dir():
        return dot_git.resolve()
    if not dot_git.is_file():
        return None

    try:
        pointer = dot_git.read_text(encoding="utf-8").strip()
        if not pointer.lower().startswith("gitdir:"):
            return None
        admin_value = pointer.split(":", 1)[1].strip()
        admin_dir = Path(admin_value)
        if not admin_dir.is_absolute():
            admin_dir = (project_root / admin_dir).resolve()
        common_file = admin_dir / "commondir"
        if common_file.is_file():
            common_value = common_file.read_text(encoding="utf-8").strip()
            return (admin_dir / common_value).resolve()
        return admin_dir.resolve()
    except (OSError, ValueError):
        return None


def _settings_env_files(backend_root: Path) -> tuple[str, ...]:
    """Resolve shared, repository, and backend dotenv files in override order."""
    project_root = backend_root.parent
    candidates: list[Path] = []
    if common_dir := _git_common_dir(project_root):
        candidates.append(common_dir / _SHARED_ENV_FILENAME)
    candidates.extend((project_root / ".env", backend_root / ".env"))
    return tuple(str(candidate) for candidate in candidates)


_SETTINGS_ENV_FILES = _settings_env_files(_BACKEND_ROOT)

# Pre-load GOOGLE_APPLICATION_CREDENTIALS from the same dotenv chain so that
# google.auth.default() can discover it before Settings is constructed.
_dotenv: dict[str, str | None] = {}
for _env_file in _SETTINGS_ENV_FILES:
    _dotenv.update(dotenv_values(_env_file))
if _gac := _dotenv.get("GOOGLE_APPLICATION_CREDENTIALS"):
    # Resolve relative paths against the backend root directory
    _gac_path = Path(_gac)
    if not _gac_path.is_absolute():
        backend_candidate = (_BACKEND_ROOT / _gac_path).resolve()
        common_dir = _git_common_dir(_PROJECT_ROOT)
        shared_candidate = (common_dir / _gac_path).resolve() if common_dir is not None else None
        _gac_path = backend_candidate if backend_candidate.is_file() or shared_candidate is None else shared_candidate
    os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = str(_gac_path)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_SETTINGS_ENV_FILES,
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # --- Application ---
    app_env: str = "development"
    app_debug: bool = False
    app_name: str = "3D Development Platform"
    app_version: str = "0.1.0"
    render_git_commit: str = ""
    classroom_release: bool = False
    # Opt-in, dedicated classroom allocation. No cohort, funding or paid creator by default.
    studio_pilot_users: frozenset[UUID] = frozenset()
    studio_funded_month: str = ""
    studio_funded_credits: int = Field(default=0, ge=0)
    studio_astra_enabled: bool = False
    # Independent opt-in for the standard site. Zero leaves paid creation disabled.
    studio_public_monthly_credits: int = Field(default=0, ge=0)
    # None keeps existing installations on the public pool. Explicit zero disables paid parks.
    studio_park_monthly_credits: int | None = Field(default=None, ge=0)
    # Shared only by the admin/cofounder Blender generator. UTC month, opt-in.
    astra_building_monthly_credits: int = Field(default=0, ge=0)
    # Dedicated opt-in key. Map tiles and login credentials are never used for image search.
    studio_vision_api_key: str = Field(default="", repr=False)
    # Only allow reviewed short-context rates. The classroom explicitly chooses
    # the model, with no automatic retry or substitution after an API error.
    studio_astra_model: Literal["gpt-6.3-astra", "gpt-6.2-astra"] = "gpt-6.3-astra"
    classroom_asset_receipt: str = ""

    @property
    def release_commit(self) -> str | None:
        """Expose only a Git object ID, never arbitrary environment content."""
        value = self.render_git_commit.strip()
        return value.lower() if re.fullmatch(r"[0-9a-fA-F]{40}", value) else None

    # --- Database ---
    database_url: str = "postgresql+asyncpg://devuser:devpassword@localhost:5432/dev_platform"
    database_url_sync: str = "postgresql://devuser:devpassword@localhost:5432/dev_platform"

    @model_validator(mode="after")
    def _normalize_database_urls(self) -> "Settings":
        """Handle Render's postgres:// URL format.

        Render provides DATABASE_URL as postgres://... which needs:
        - postgresql+asyncpg:// for the async engine
        - postgresql:// for sync (Alembic / Celery)
        """
        url = self.database_url
        # Render gives postgres:// — SQLAlchemy needs postgresql://
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql://", 1)
        # Ensure async driver is present
        if url.startswith("postgresql://"):
            async_url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
            self.database_url = async_url
        # Derive sync URL by stripping +asyncpg
        self.database_url_sync = self.database_url.replace("+asyncpg", "")
        return self

    # --- Redis ---
    redis_url: str = "redis://localhost:6379/0"
    celery_default_queue: str = Field(default="celery", min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")
    # Only explicitly configured reverse proxies can supply client addresses.
    trusted_proxy_cidrs: str = ""
    maps_requests_per_hour: int = Field(default=3000, ge=1, le=1000000)

    @model_validator(mode="after")
    def _validate_trusted_proxy_cidrs(self) -> "Settings":
        import ipaddress

        for value in self.trusted_proxy_cidrs.split(","):
            if value.strip():
                network = ipaddress.ip_network(value.strip())
                if network.prefixlen == 0:
                    raise ValueError("Trusted proxy networks cannot include all addresses")
        return self

    # --- Security ---
    jwt_secret_key: str = "change-this-in-production"
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 30
    jwt_refresh_token_expire_days: int = 7
    allowed_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5174,http://127.0.0.1:5174,"
        "http://localhost:5175,http://127.0.0.1:5175,"
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:3001,http://127.0.0.1:3001"
    )

    @property
    def cors_origins(self) -> List[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    @property
    def cors_allow_origin_regex(self) -> str | None:
        if self.is_production:
            return None
        return r"^https?://localhost(:\d+)?$"

    # --- SMTP (Password Reset Emails) ---
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_sender: str = ""

    # --- OAuth2 Social Login ---
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8000/api/v1/auth/oauth/google/callback"
    microsoft_client_id: str = ""
    microsoft_client_secret: str = ""
    microsoft_redirect_uri: str = "http://localhost:8000/api/v1/auth/oauth/microsoft/callback"
    frontend_url: str = "http://localhost:5175"

    # --- API Keys ---
    anthropic_api_key: str = ""
    openai_api_key: str = ""
    mapbox_access_token: str = ""
    meshy_api_key: str = ""
    meshy_api_base: str = "https://api.meshy.ai"
    # Hard floor on the Meshy account balance: any generation that would start
    # while balance is at/below this floor is refused. 0 disables the guard.
    # Protects against runaway batch spend (there was previously NO cap).
    meshy_min_balance_floor: int = 100
    stability_api_key: str = ""
    stability_api_base: str = "https://api.stability.ai"
    tripo_api_key: str = ""
    tripo_api_base: str = "https://api.tripo3d.ai"
    default_generation_engine: str = "meshy"
    # GLB post-processing (texture downscale + JPEG re-encode before storage)
    glb_optimization_enabled: bool = True
    glb_max_texture_dim: int = 1024
    # Archetype model cache: generate once per (archetype, variant, engine)
    archetype_cache_enabled: bool = True
    # How long a losing claimer waits for the winner. Must cover the winner's
    # WORST-case runtime (MESHY_MAX_RUNTIME_S = 2700s incl. refine retry) —
    # a shorter wait makes duplicate paid generations systematic, defeating
    # the cache on exactly the generate-all batches it exists for.
    archetype_cache_wait_s: int = 2820
    # Model library first: a user-saved library model of the same archetype
    # substitutes for a paid text-mode generation (Meshy only fills gaps).
    model_library_first_enabled: bool = True
    gemini_api_key: str = ""
    omni_video_model: str = "gemini-omni-1.1-flash"
    omni_video_timeout_seconds: int = 600
    seedance_video_timeout_seconds: int = 900

    kling_animation_enabled: bool = False
    kling_animation_endpoint: str = "fal-ai/kling-video/v3/pro/image-to-video"
    # fal list price checked 2026-10-06: silent Pro video $0.112 / second.
    kling_animation_cost_per_second_usd: float = Field(default=0.112, gt=0)
    kling_animation_credit_cost: int = Field(default=50, gt=0)
    google_maps_api_key: str = ""
    direct_3d_street_view_context_enabled: bool = False
    fal_key: str = ""
    fal_style_model: str = "fal-ai/fast-sdxl/image-to-image"
    gemini_2d_image_model: str = NANO_BANANA_MODEL
    master_plan_2d_style_model: str = NANO_BANANA_MODEL
    master_plan_2d_image_provider: str = "vertex"
    master_plan_3d_image_provider: str = "vertex"
    layout_ai_provider: str = "claude"

    @model_validator(mode="after")
    def _normalize_openai_api_key(self) -> "Settings":
        """Accept the temporary OPENAI alias while local testing GPT Image 2."""
        if not self.openai_api_key:
            self.openai_api_key = os.environ.get("OPENAI", "") or _dotenv.get("OPENAI", "") or ""
        return self

    @model_validator(mode="after")
    def _normalize_google_maps_api_key(self) -> "Settings":
        """Let the backend reuse the browser Maps key in local development.

        The recovered workspace historically stored the working Maps key as
        ``VITE_GOOGLE_MAPS_API_KEY`` because Google Tiles consumes it in the
        frontend. Backend Maps proxies should prefer a dedicated
        ``GOOGLE_MAPS_API_KEY`` when present, but must not silently behave as
        unconfigured when only the established Vite name exists.
        """
        if not self.google_maps_api_key:
            self.google_maps_api_key = (
                os.environ.get("VITE_GOOGLE_MAPS_API_KEY", "") or _dotenv.get("VITE_GOOGLE_MAPS_API_KEY", "") or ""
            )
        return self

    # --- Vertex AI (Imagen 3) ---
    vertex_ai_project: str = ""
    vertex_ai_location: str = "northamerica-northeast1"
    vertex_ai_imagen_model: str = "imagen-3.0-capability-001"
    google_application_credentials: str = ""

    @model_validator(mode="after")
    def _set_gcloud_credentials_env(self) -> "Settings":
        """Propagate GOOGLE_APPLICATION_CREDENTIALS to os.environ so that
        google.auth.default() can discover the service-account key."""
        if self.google_application_credentials and not os.environ.get("GOOGLE_APPLICATION_CREDENTIALS"):
            cred_path = Path(self.google_application_credentials)
            if not cred_path.is_absolute():
                cred_path = (_BACKEND_ROOT / cred_path).resolve()
            os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = str(cred_path)
        return self

    # --- Object Storage ---
    s3_bucket_name: str = "dev-platform-uploads"
    s3_region: str = "us-east-1"
    s3_endpoint_url: str = "http://localhost:9000"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "minioadmin"

    # --- Monitoring ---
    sentry_dsn: str = ""
    log_level: str = "INFO"

    # --- Render Cost Controls ---
    # 0 disables the global cap. Set in staging/production to stop runaway provider spend.
    render_global_daily_token_cap: int = 0
    # Roll out only with migration 030 and a direct3d worker + Celery beat.
    documentary_360_context_enabled: bool = False
    documentary_360_tiles_enabled: bool = True
    documentary_360_geography_enabled: bool = True
    # API-only opt-in for deployments that keep ordinary Direct 3D synchronous.
    # The worker still needs DIRECT_3D_JOBS_ENABLED, direct3d and maintenance beat.
    documentary_360_api_queue_enabled: bool = False
    direct_3d_jobs_enabled: bool = False
    direct_3d_images_enabled: bool = True
    direct_3d_queue_name: str = Field(default="direct3d", min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")
    direct_3d_queue_limit: int = 16
    direct_3d_project_queue_limit: int = 2
    direct_3d_queue_timeout_seconds: int = 900
    # Longer than the worker's 600-second hard limit. Running jobs never retry.
    direct_3d_recovery_seconds: int = 900

    @model_validator(mode="after")
    def _validate_render_queue(self) -> "Settings":
        if (self.studio_pilot_users or self.studio_astra_enabled) and not self.classroom_release:
            raise ValueError("The student credit pilot requires CLASSROOM_RELEASE")
        if self.classroom_release:
            if not self.direct_3d_jobs_enabled:
                raise ValueError("CLASSROOM_RELEASE requires DIRECT_3D_JOBS_ENABLED")
            deferred_keys = (
                self.anthropic_api_key,
                self.gemini_api_key,
                self.meshy_api_key,
                self.tripo_api_key,
                self.stability_api_key,
                self.fal_key,
                self.vertex_ai_project,
            )
            if any(deferred_keys):
                raise ValueError("Classroom services must not receive keys for deferred AI, mesh or video providers")
            # Legacy saved layouts still have their deterministic fallback.
            self.layout_ai_provider = "none"
        if not 1 <= self.direct_3d_queue_limit <= 64:
            raise ValueError("DIRECT_3D_QUEUE_LIMIT must be between 1 and 64")
        if not 1 <= self.direct_3d_project_queue_limit <= self.direct_3d_queue_limit:
            raise ValueError("DIRECT_3D_PROJECT_QUEUE_LIMIT exceeds the global queue")
        if self.direct_3d_recovery_seconds < 660 or self.direct_3d_queue_timeout_seconds < 60:
            raise ValueError("Image recovery must outlive the worker hard limit; queue expiry must be at least 60s")
        if (
            self.is_production
            and accepts_image_jobs(self, documentary=True)
            and self.render_global_daily_token_cap <= 0
        ):
            raise ValueError("Durable production images require a positive RENDER_GLOBAL_DAILY_TOKEN_CAP")
        return self

    # --- Upload Limits ---
    max_upload_size_mb: int = 100
    processing_workers: int = 2

    # --- Urban Intelligence DNA ---
    # Socrata app tokens — optional but strongly recommended (unauthenticated
    # requests are throttled aggressively). One token per portal domain.
    calgary_socrata_app_token: str = ""
    edmonton_socrata_app_token: str = ""
    # Opendatasoft Explore API key for opendata.vancouver.ca — optional, raises
    # the anonymous daily rate quota. Toronto's ArcGIS server has no key at all.
    vancouver_ods_api_key: str = ""
    urban_dna_agent_model: str = "claude-sonnet-5"
    # Design Director: the whole-plan design review that runs after the expert
    # merge (coherence audit + design synthesis). Empty falls back to
    # urban_dna_agent_model; set a stronger model here to buy design judgement
    # without changing the four discipline experts.
    design_director_model: str = ""
    design_director_enabled: bool = True
    urban_dna_cache_ttl_hours: int = 168  # default TTL when a DatasetSpec has no refresh_days
    # Hard USD ceiling per master-plan generation across all planning-agent calls. 0 disables.
    planning_agents_max_usd: float = 5.0
    # Master Planner: one LLM composes the whole-plan design spec (bands with
    # variety, typologies, landscape structure) at draw time; the spec is
    # cached on the scenario row so redraws are free and deterministic.
    master_planner_enabled: bool = True
    policy_corpus_bucket_prefix: str = "policy"

    @property
    def max_upload_size_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @model_validator(mode="after")
    def _validate_production_safety(self) -> "Settings":
        """Refuse unsafe defaults when running a production environment."""
        if not self.is_production:
            return self

        if self.app_debug:
            raise ValueError("APP_DEBUG must be false in production")

        secret = self.jwt_secret_key.strip().lower()
        placeholder = re.search(r"change[-_ ]?(?:this|me)|replace|placeholder|(?:^|[-_ ])your(?:[-_ ]|$)", secret)
        repeated = re.fullmatch(r"(.{1,16})\1+", secret)
        if len(secret.encode("utf-8")) < 32 or secret in _UNSAFE_JWT_SECRET_VALUES or placeholder or repeated:
            raise ValueError(
                "JWT_SECRET_KEY must be a unique random secret of at least 32 bytes in production; "
                "defaults, placeholders and repeated values are not allowed"
            )

        origins = self.cors_origins
        if not origins:
            raise ValueError("ALLOWED_ORIGINS must be explicitly set in production")

        unsafe_origins = [
            origin
            for origin in origins
            if origin == "*" or any(marker in origin.lower() for marker in _LOCAL_ORIGIN_MARKERS)
        ]
        if unsafe_origins:
            raise ValueError("ALLOWED_ORIGINS must not include wildcard or localhost origins in production")

        return self


def accepts_image_jobs(settings: Settings, *, documentary: bool = False) -> bool:
    return settings.direct_3d_images_enabled and (
        settings.direct_3d_jobs_enabled or (documentary and settings.documentary_360_api_queue_enabled)
    )


@lru_cache()
def get_settings() -> Settings:
    return Settings()
