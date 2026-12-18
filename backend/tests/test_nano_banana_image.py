import base64
import io
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
import uuid

import httpx
import pytest
from PIL import Image, PngImagePlugin


def png(image, **options):
    out = io.BytesIO()
    image.save(out, format="PNG", **options)
    return base64.b64encode(out.getvalue()).decode()


def provider(monkeypatch, response):
    from app.services import nano_banana_image as nano

    calls = []

    class Client:
        def __init__(self, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        async def post(self, url, **kwargs):
            calls.append((url, kwargs))
            if isinstance(response, Exception):
                raise response
            return response

    monkeypatch.setattr(nano.httpx, "AsyncClient", Client)
    return nano, calls


@pytest.mark.asyncio
async def test_google_interactions_keeps_roles_camera_frame_and_original_without_openai(
    monkeypatch,
):
    # The arbitrary browser aspect is padded, never stretched, to Google's
    # supported ratio; the returned viewport removes only that same padding.
    metadata = PngImagePlugin.PngInfo()
    metadata.add_text("fixture", "provider metadata must survive alignment")
    original = png(Image.new("RGB", (324, 216), "green"), pnginfo=metadata)
    nano, calls = provider(
        monkeypatch,
        httpx.Response(
            200,
            json={
                "status": "completed",
                "id": "receipt-1",
                "steps": [
                    {
                        "type": "model_output",
                        "content": [
                            {
                                "type": "image",
                                "mime_type": "image/png",
                                "data": original,
                            }
                        ],
                    }
                ],
            },
        ),
    )
    source = png(Image.new("RGB", (160, 100), "blue"))
    result = await nano.generate_nano_banana_image(
        "google-key",
        [
            {"text": "Scene capture"},
            {"inlineData": {"mimeType": "image/png", "data": source}},
            {"text": "Preserve the placed buildings and landmarks."},
        ],
        target_size=(160, 100),
        same_camera_images={source},
    )
    assert len(calls) == 1
    url, params = calls[0]
    assert url == "https://generativelanguage.googleapis.com/v1beta/interactions"
    assert params["headers"]["x-goog-api-key"] == "google-key"
    assert params["headers"]["Api-Revision"] == "2026-05-20"
    body = params["json"]
    assert body["model"] == "gemini-nano-banana-3"
    assert body["response_format"] == {
        "type": "image",
        "mime_type": "image/png",
        "aspect_ratio": "3:2",
        "image_size": "2K",
    }
    assert body["store"] is False
    assert "tools" not in body and "temperature" not in body
    assert body["input"][-1]["text"].endswith("Preserve the placed buildings and landmarks.")
    image_part = next(part for part in body["input"] if part["type"] == "image")
    padded = Image.open(io.BytesIO(base64.b64decode(image_part["data"])))
    assert padded.size == (162, 108)
    assert padded.getpixel((1, 4)) == (0, 0, 255)
    assert result.image.size == (160, 100)
    assert result.provider_image_base64 == original


@pytest.mark.asyncio
@pytest.mark.parametrize("status,billing", [(401, "unproduced"), (429, "unproduced"), (500, "unknown")])
async def test_provider_failure_never_retries_or_falls_back(monkeypatch, status, billing):
    nano, calls = provider(
        monkeypatch,
        httpx.Response(status, json={"error": {"message": "Provider unavailable"}}),
    )
    with pytest.raises(nano.NanoBananaProviderError) as err:
        await nano.generate_nano_banana_image("google-key", [{"text": "Render"}], target_size=(512, 512))
    assert err.value.billing_status == billing
    assert len(calls) == 1


@pytest.mark.asyncio
async def test_unreadable_inputs_are_rejected_before_a_paid_request(monkeypatch):
    nano, calls = provider(monkeypatch, httpx.Response(200, json={}))
    with pytest.raises(nano.NanoBananaProviderError) as err:
        await nano.generate_nano_banana_image(
            "google-key",
            [{"inlineData": {"data": "not-an-image", "mimeType": "image/png"}}],
            target_size=(512, 512),
        )
    assert err.value.billing_status == "unproduced"
    assert calls == []


@pytest.mark.asyncio
async def test_bad_request_explains_google_rejection_without_exposing_key(monkeypatch):
    nano, calls = provider(
        monkeypatch,
        httpx.Response(400, json={"error": {"message": "Unsupported request field; credential AQ.private-test-key"}}),
    )
    with pytest.raises(nano.NanoBananaProviderError) as caught:
        await nano.generate_nano_banana_image("AQ.private-test-key", [{"text": "Render"}], target_size=(512, 512))
    assert "Unsupported request field" in str(caught.value)
    assert "AQ.private-test-key" not in str(caught.value)
    assert caught.value.billing_status == "unproduced"
    assert len(calls) == 1


@pytest.mark.asyncio
async def test_native_jpeg_preserves_decoded_original_as_lossless_png(monkeypatch):
    image = Image.new("RGB", (256, 256), (89, 123, 67))
    raw = io.BytesIO()
    image.save(raw, format="JPEG", quality=95)
    encoded = base64.b64encode(raw.getvalue()).decode()
    expected = png(Image.open(io.BytesIO(raw.getvalue())).convert("RGB"))
    nano, calls = provider(
        monkeypatch,
        httpx.Response(
            200,
            json={
                "status": "completed",
                "steps": [
                    {"type": "model_output", "content": [{"type": "image", "mime_type": "image/jpeg", "data": encoded}]}
                ],
            },
        ),
    )
    result = await nano.generate_nano_banana_image(
        "google-key", [{"text": "Render"}], target_size=(256, 256), model="gemini-nano-banana-2.1"
    )
    assert calls[0][1]["json"]["model"] == "gemini-nano-banana-2.1"
    assert calls[0][1]["json"]["response_format"]["mime_type"] == "image/jpeg"
    assert result.provider_image_base64 == expected
    assert png(result.image) == expected


@pytest.mark.asyncio
async def test_text_only_or_incomplete_response_cannot_be_called_a_success(monkeypatch):
    nano, calls = provider(
        monkeypatch,
        httpx.Response(
            200,
            json={
                "status": "completed",
                "steps": [
                    {
                        "type": "model_output",
                        "content": [{"type": "text", "text": "Cannot render"}],
                    }
                ],
            },
        ),
    )
    with pytest.raises(nano.NanoBananaProviderError) as err:
        await nano.generate_nano_banana_image("google-key", [{"text": "Render"}], target_size=(512, 512))
    assert err.value.billing_status == "unknown"
    assert len(calls) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("model", ["gemini-nano-banana-3", "gemini-nano-banana-2.1"])
async def test_classic_and_saved_edit_path_routes_google_and_keeps_mask_roles(
    monkeypatch,
    model,
):
    from app.api.v1 import render

    original = png(Image.new("RGB", (512, 512), "green"))
    nano, calls = provider(
        monkeypatch,
        httpx.Response(
            200,
            json={
                "status": "completed",
                "steps": [
                    {
                        "type": "model_output",
                        "content": [
                            {
                                "type": "image",
                                "data": original,
                                "mime_type": "image/png",
                            }
                        ],
                    }
                ],
            },
        ),
    )
    req = render.RenderRequest(
        prompt="Make a lively courtyard",
        image_base64=original,
        previous_render_base64=original,
        mask_base64=png(Image.new("RGB", (512, 512), "white")),
        model=model,
    )
    result = await render._generate_render_image(
        req,
        SimpleNamespace(gemini_api_key="google-key", openai_api_key="", vertex_ai_project=""),
        req.model,
    )
    assert result.image_base64
    assert result.provider_image_base64 == original
    assert len(calls) == 1
    assert calls[0][1]["json"]["model"] == req.model
    assert "white = edit" in str(calls[0][1]["json"]["input"])
    assert req.model in render._ALLOWED_MODELS


@pytest.mark.asyncio
@pytest.mark.parametrize("model", ["gemini-nano-banana-3", "gemini-nano-banana-2.1"])
async def test_google_queue_admission_does_not_require_openai(monkeypatch, model):
    from app.services import render_attempts as attempts
    from tests.test_direct_3d_render import _request

    request = _request(model=model, presentation_mode="scene").model_copy(update={"project_id": uuid.UUID(int=1)})
    db = AsyncMock()
    db.add = MagicMock()
    db.scalar.return_value = None
    db.scalars.return_value = SimpleNamespace(all=lambda: [])
    monkeypatch.setattr(
        attempts,
        "get_settings",
        lambda: SimpleNamespace(
            direct_3d_jobs_enabled=True,
            direct_3d_images_enabled=True,
            gemini_api_key="google-key",
            openai_api_key="",
            direct_3d_queue_limit=16,
            direct_3d_project_queue_limit=2,
        ),
    )
    for name in (
        "check_project_permission",
        "reserve_image_trial_slot",
        "write_evidence",
        "deliver_attempt",
    ):
        monkeypatch.setattr(attempts, name, AsyncMock())
    attempt = await attempts.submit_attempt(
        db,
        SimpleNamespace(id=uuid.UUID(int=2), role="editor", render_credits=1000, credits_reset_at=None),
        request,
        "test-google-only",
    )
    assert attempt.model == model
    attempts.write_evidence.assert_awaited_once()
    attempts.deliver_attempt.assert_awaited_once_with(attempt.id)
    assert db.commit.await_count == 1


@pytest.mark.asyncio
async def test_prompt_only_render_uses_generate_content_with_explicit_shape_and_no_thinking_budget(monkeypatch):
    from app.api.v1 import render

    image = {"inlineData": {"mimeType": "image/png", "data": "mock-image"}}
    _, calls = provider(
        monkeypatch,
        httpx.Response(200, json={"candidates": [{"content": {"parts": [image]}}]}),
    )
    settings = SimpleNamespace(gemini_api_key="google-key", vertex_ai_project="")
    req = render.RenderRequest(prompt="Build a square. " * 100, aspect_ratio="16:9", thinking_budget=512)
    result = await render._generate_render_image(req, settings, render._GEMINI_RENDER_MODEL)
    assert result == "mock-image"
    assert len(calls) == 1
    url, params = calls[0]
    assert url == "https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent"
    assert params["headers"]["x-goog-api-key"] == "google-key"
    config = params["json"]["generationConfig"]
    assert config["imageConfig"] == {"imageSize": "2K", "aspectRatio": "16:9"}
    assert "thinkingConfig" not in config and "temperature" not in config


def test_vertex_uses_global_endpoint_for_nano_banana_and_keeps_flash_regional():
    from app.api.v1 import render

    settings = SimpleNamespace(gemini_api_key="", vertex_ai_project="test-project")
    assert render._build_gemini_url(settings) == (
        "https://aiplatform.googleapis.com/v1/projects/test-project/locations/global/"
        "publishers/google/models/gemini-nano-banana-3:generateContent"
    )
    assert "us-central1-aiplatform.googleapis.com" in render._build_gemini_url(settings, "gemini-3.1-flash-image")


def test_reference_cleanup_uses_the_current_google_model_without_temperature(monkeypatch):
    from app.processing import image_cleanup

    source = png(Image.new("RGB", (144, 108), "blue"))
    result = png(Image.new("RGB", (144, 108), "green"))
    monkeypatch.setattr(image_cleanup, "get_settings", lambda: SimpleNamespace(gemini_api_key="google-key"))
    post = MagicMock(
        return_value=httpx.Response(
            200, json={"candidates": [{"content": {"parts": [{"inlineData": {"data": result}}]}}]}
        )
    )
    monkeypatch.setattr(image_cleanup.httpx, "post", post)
    assert image_cleanup.clean_reference_image(base64.b64decode(source)) == base64.b64decode(result)
    post.assert_called_once()
    assert post.call_args.args[0].endswith("/models/gemini-nano-banana-3:generateContent")
    assert post.call_args.kwargs["headers"]["x-goog-api-key"] == "google-key"
    config = post.call_args.kwargs["json"]["generationConfig"]
    assert config["imageConfig"] == {"aspectRatio": "4:3", "imageSize": "1K"}
    assert "temperature" not in config


@pytest.mark.parametrize("override", ["", "gemini-3.1-flash-image"])
def test_plan_image_defaults_and_explicit_overrides(monkeypatch, override):
    from google import genai
    from app.core.config import Settings
    from app.services import layout_planner, master_plan_2d

    for field in ("gemini_2d_image_model", "master_plan_2d_style_model"):
        assert Settings.model_fields[field].default == "gemini-nano-banana-3"
    monkeypatch.setattr(layout_planner.settings, "gemini_2d_image_model", override)
    monkeypatch.setattr(master_plan_2d.settings, "master_plan_2d_style_model", override)
    monkeypatch.setattr(master_plan_2d.settings, "gemini_api_key", "google-key")
    client = MagicMock()
    monkeypatch.setattr(genai, "Client", MagicMock(return_value=client))
    source = Image.new("RGB", (160, 90), "green")
    generate = client.models.generate_content
    generate.return_value.candidates = [MagicMock()]
    generate.return_value.candidates[0].content.parts = [
        SimpleNamespace(inline_data=SimpleNamespace(data=base64.b64decode(png(source))))
    ]
    result, error = master_plan_2d._run_gemini_style_pass(base_image=source, prompt="Render the plan")
    assert error is None and result.size == source.size
    generate.assert_called_once()
    assert (
        generate.call_args.kwargs["model"]
        == layout_planner._gemini_2d_image_model()
        == (override or "gemini-nano-banana-3")
    )
    config = generate.call_args.kwargs["config"]
    assert config.temperature is None
    if not override:
        assert config.image_config.aspect_ratio == "16:9"
        assert config.image_config.image_size == "1K"
