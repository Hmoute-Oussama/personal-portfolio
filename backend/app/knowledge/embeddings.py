from collections.abc import Sequence
from typing import Protocol

from azure.identity.aio import ClientSecretCredential
from openai import APIConnectionError, AsyncOpenAI, InternalServerError, RateLimitError
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

from app.core.config import Settings
from app.core.errors import IntegrationUnavailable

_AZURE_OPENAI_SCOPE = "https://cognitiveservices.azure.com/.default"


class EmbeddingClient(Protocol):
    async def embed_texts(
        self, texts: Sequence[str], *, batch_size: int = 16
    ) -> list[list[float]]: ...


class AzureEmbeddingClient:
    def __init__(self, settings: Settings) -> None:
        endpoint = settings.foundry_embedding_endpoint
        deployment = settings.foundry_embedding_deployment
        tenant_id = settings.azure_tenant_id
        client_id = settings.azure_client_id
        client_secret = settings.azure_client_secret
        if not endpoint or not deployment or not tenant_id or not client_id or not client_secret:
            raise IntegrationUnavailable("embeddings")
        self._deployment = deployment
        self._credential = ClientSecretCredential(
            tenant_id=tenant_id,
            client_id=client_id,
            client_secret=client_secret.get_secret_value(),
        )
        self._client = AsyncOpenAI(
            api_key=self._get_token,
            base_url=f"{endpoint.rstrip('/')}/openai/v1/",
            timeout=settings.agent_timeout_seconds,
            max_retries=0,
        )

    async def _get_token(self) -> str:
        token = await self._credential.get_token(_AZURE_OPENAI_SCOPE)
        return token.token

    @retry(
        retry=retry_if_exception_type((RateLimitError, InternalServerError, APIConnectionError)),
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=1, max=8),
        reraise=True,
    )
    async def _embed_batch(self, texts: Sequence[str]) -> list[list[float]]:
        response = await self._client.embeddings.create(
            model=self._deployment,
            input=list(texts),
            encoding_format="float",
        )
        return [list(item.embedding) for item in sorted(response.data, key=lambda item: item.index)]

    async def embed_texts(self, texts: Sequence[str], *, batch_size: int = 16) -> list[list[float]]:
        if not texts:
            return []
        vectors: list[list[float]] = []
        for start in range(0, len(texts), batch_size):
            vectors.extend(await self._embed_batch(texts[start : start + batch_size]))
        return vectors

    async def embed_query(self, text: str) -> list[float]:
        vectors = await self.embed_texts([text])
        return vectors[0]

    async def close(self) -> None:
        await self._client.close()
        await self._credential.close()
