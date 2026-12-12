"""Cliente oficial Python (zero dependências externas) para a API BuscaProcessos."""

from __future__ import annotations

import hashlib
import hmac
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Union

DEFAULT_BASE_URL = "https://api.buscaprocessos.app.br"


class BuscaProcessosApiError(Exception):
    def __init__(
        self,
        message: str,
        *,
        status: int = 500,
        code: str = "API_ERROR",
        body: Any = None,
        request_id: Optional[str] = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.body = body
        self.request_id = request_id


def format_cnj(value: str) -> str:
    d = re.sub(r"\D", "", value or "")[:20]
    if len(d) != 20:
        return d
    return f"{d[:7]}-{d[7:9]}.{d[9:13]}.{d[13:14]}.{d[14:16]}.{d[16:20]}"


def calculate_cnj_check_digits(body_18_digits: str) -> Optional[str]:
    clean = re.sub(r"\D", "", body_18_digits or "")
    if len(clean) != 18:
        return None
    remainder = int(f"{clean}00") % 97
    return f"{98 - remainder:02d}"


def is_valid_cnj(value: str) -> bool:
    d = re.sub(r"\D", "", value or "")
    if len(d) != 20:
        return False
    body = f"{d[:7]}{d[9:]}00"
    expected = 98 - (int(body) % 97)
    return expected == int(d[7:9])


def verify_webhook_signature(
    raw_body: Union[bytes, str],
    signature_header: Optional[str],
    secret: str,
) -> bool:
    if not secret or not signature_header or raw_body is None:
        return False
    header_clean = signature_header.strip()
    hex_sig = header_clean[7:] if header_clean.lower().startswith("sha256=") else header_clean
    if not re.fullmatch(r"[a-fA-F0-9]{64}", hex_sig):
        return False
    payload_bytes = raw_body if isinstance(raw_body, bytes) else raw_body.encode("utf-8")
    expected_hex = hmac.new(secret.encode("utf-8"), payload_bytes, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected_hex.lower(), hex_sig.lower())


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class BuscaProcessosClient:
    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = DEFAULT_BASE_URL,
        max_wait_seconds: float = 90.0,
        timeout_seconds: float = 30.0,
    ) -> None:
        if not api_key or not api_key.strip():
            raise ValueError("BuscaProcessosClient requer uma `api_key` válida.")
        self.api_key = api_key.strip()
        self.base_url = base_url.rstrip("/")
        self.max_wait_seconds = max_wait_seconds
        self.timeout_seconds = timeout_seconds

    def _raw_call(
        self,
        url: str,
        method: str = "GET",
        body: Optional[Dict[str, Any]] = None,
    ) -> tuple[int, Dict[str, str], Any]:
        base = urllib.parse.urlsplit(self.base_url)
        target = urllib.parse.urlsplit(url)
        if (base.scheme, base.netloc) != (target.scheme, target.netloc):
            raise ValueError("Origem inválida.")
        headers = {
            "Accept": "application/json",
            "X-API-Key": self.api_key,
            "User-Agent": "buscaprocessos-python/1.0.0",
        }
        data_bytes = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            data_bytes = json.dumps(body).encode("utf-8")

        req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method)
        try:
            with urllib.request.build_opener(_NoRedirect()).open(req, timeout=self.timeout_seconds) as resp:
                raw_text = resp.read().decode("utf-8", errors="replace")
                resp_headers = {k.lower(): v for k, v in resp.headers.items()}
                parsed = json.loads(raw_text) if raw_text else None
                return resp.status, resp_headers, parsed
        except urllib.error.HTTPError as exc:
            raw_text = exc.read().decode("utf-8", errors="replace")
            resp_headers = {k.lower(): v for k, v in exc.headers.items()} if exc.headers else {}
            try:
                parsed = json.loads(raw_text) if raw_text else None
            except json.JSONDecodeError:
                parsed = {"raw": raw_text}
            return exc.code, resp_headers, parsed

    def request(
        self,
        path: str,
        *,
        method: str = "GET",
        query: Optional[Dict[str, Any]] = None,
        body: Optional[Dict[str, Any]] = None,
        auto_poll: bool = True,
    ) -> Any:
        url = path if path.startswith("http") else f"{self.base_url}{path}"
        if query:
            pairs: List[tuple[str, str]] = []
            for k, v in query.items():
                if v is None or v == "":
                    continue
                if isinstance(v, list):
                    for item in v:
                        pairs.append((k, str(item)))
                else:
                    pairs.append((k, str(v)))
            if pairs:
                sep = "&" if "?" in url else "?"
                url = f"{url}{sep}{urllib.parse.urlencode(pairs)}"

        started = time.monotonic()
        status, headers, parsed = self._raw_call(url, method=method, body=body)

        while auto_poll and status == 202:
            if (time.monotonic() - started) >= self.max_wait_seconds:
                raise BuscaProcessosApiError(
                    f"Tempo limite ({self.max_wait_seconds}s) atingido aguardando consulta HTTP 202.",
                    status=202,
                    code="CLIENT_POLL_TIMEOUT",
                    body=parsed,
                )
            data_obj = parsed.get("data", {}) if isinstance(parsed, dict) else {}
            status_url = data_obj.get("statusUrl") or headers.get("location")
            if not status_url:
                raise ValueError("HTTP 202 sem URL de acompanhamento.")
            poll_ms = data_obj.get("pollAfterMs")
            retry_after = headers.get("retry-after")
            wait_sec = (
                float(poll_ms) / 1000.0
                if isinstance(poll_ms, (int, float)) and poll_ms > 0
                else float(retry_after)
                if retry_after and retry_after.isdigit()
                else 2.0
            )
            time.sleep(min(wait_sec, 10.0))
            next_url = status_url if status_url.startswith("http") else f"{self.base_url}{status_url}"
            status, headers, parsed = self._raw_call(next_url, method="GET")

        if status < 200 or status >= 300:
            err_obj = parsed.get("error", {}) if isinstance(parsed, dict) else {}
            raise BuscaProcessosApiError(
                err_obj.get("message") or f"BuscaProcessos API retornou HTTP {status}",
                status=status,
                code=err_obj.get("code") or f"HTTP_{status}",
                body=parsed,
                request_id=err_obj.get("requestId"),
            )

        return parsed

    def listar_processos_por_documento(
        self,
        cpf_cnpj: str,
        *,
        limit: int = 50,
        page: int = 1,
        tribunais: Optional[List[str]] = None,
    ) -> Any:
        return self.request(
            "/v1/processos",
            query={"cpf_cnpj": cpf_cnpj, "limit": limit, "page": page, "tribunais": tribunais},
        )

    def consultar_processo_por_cnj(self, cnj: str) -> Any:
        clean = re.sub(r"\D", "", cnj or "")
        return self.request(f"/v1/processos/cnj/{clean}")

    def listar_movimentacoes_cnj(self, cnj: str, *, page: int = 1, limit: int = 50) -> Any:
        clean = re.sub(r"\D", "", cnj or "")
        return self.request(
            f"/v1/processos/cnj/{clean}/movimentacoes",
            query={"page": page, "limit": limit},
        )

    def obter_resumo_envolvido(self, cpf_cnpj: str) -> Any:
        return self.request("/v1/envolvidos/resumo", query={"cpf_cnpj": cpf_cnpj})

    def consultar_mandados_prisao(self, cpf: str) -> Any:
        return self.request("/v1/mandados", query={"cpf": cpf})

    def listar_intimacoes_oab(self, uf: str, numero: str, *, desde: Optional[str] = None, page: int = 1) -> Any:
        return self.request("/v1/intimacoes", query={"oabs": f"{uf}:{numero}", "desde": desde, "page": page})

    def listar_precatorios(self, **params: Any) -> Any:
        return self.request("/v1/precatorios", query=params)

    def criar_monitoramento_processo(self, payload: Dict[str, Any]) -> Any:
        return self.request("/v1/monitoramentos/processos", method="POST", body=payload)

    def criar_radar_novos_processos(self, payload: Dict[str, Any]) -> Any:
        return self.request("/v1/monitoramentos/novos-processos", method="POST", body=payload)

    def consultar_saldo(self) -> Any:
        return self.request("/v1/conta/saldo")
