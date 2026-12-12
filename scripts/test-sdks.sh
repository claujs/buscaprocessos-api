#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
out="$PWD/public/downloads/sdk"
(cd "$out" && shasum -a 256 -c SHA256SUMS)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
uv venv --quiet
uv pip install --offline "$out"/buscaprocessos-1.0.0-py3-none-any.whl
npm install --offline --ignore-scripts --no-audit --no-fund "$out"/buscaprocessos-sdk-1.0.0.tgz
.venv/bin/python - <<'PY'
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
from urllib.parse import urlsplit, parse_qs
from buscaprocessos import BuscaProcessosClient, BuscaProcessosApiError
import subprocess, json

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        assert self.headers['X-API-Key'] == 'test'
        assert self.path in ['/v1/monitoramentos/processos','/v1/monitoramentos/novos-processos']
        assert json.loads(self.rfile.read(int(self.headers['Content-Length']))) == {'demo':True}
        self.send_response(201)
        self.end_headers()
        self.wfile.write(b'{}')

    def do_GET(self):
        url = urlsplit(self.path)
        assert self.headers['X-API-Key'] == 'test'
        status, data = 200, {'credits': 12}
        if url.path == '/v1/processos':
            assert parse_qs(url.query)['cpf_cnpj'] == ['00000000000191']
            status, data = 202, {'statusUrl':'/v1/requests/demo','pollAfterMs':1}
        elif url.path == '/v1/requests/demo':
            data = {'done': True}
        elif url.path == '/v1/intimacoes':
            assert parse_qs(url.query) == {'oabs':['SP:123456'],'page':['1'],'desde':['2026-01-01']}
        elif url.path in ['/v1/mandados','/v1/envolvidos/resumo','/v1/precatorios',
                          '/v1/processos/cnj/123','/v1/processos/cnj/123/movimentacoes']:
            data = {'path':url.path}
        elif url.path == '/error':
            status = 401
        else:
            assert url.path == '/v1/conta/saldo'
        self.send_response(status)
        self.end_headers()
        self.wfile.write(json.dumps({'data':data}).encode())

with HTTPServer(('127.0.0.1',0),Handler) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    base = 'http://127.0.0.1:%d' % server.server_port
    client = BuscaProcessosClient('test',base_url=base)
    assert client.consultar_saldo()['data']['credits'] == 12
    assert client.listar_processos_por_documento('00000000000191')['data']['done']
    client.consultar_processo_por_cnj('123')
    client.listar_movimentacoes_cnj('123')
    client.obter_resumo_envolvido('demo')
    client.consultar_mandados_prisao('demo')
    client.listar_precatorios()
    client.listar_intimacoes_oab('SP','123456',desde='2026-01-01')
    client.criar_monitoramento_processo({'demo':True})
    client.criar_radar_novos_processos({'demo':True})
    try:
        client.request('/error')
        raise AssertionError()
    except BuscaProcessosApiError as exc:
        assert exc.status == 401
    subprocess.run(['node','--input-type=module','-e', """
import assert from 'node:assert/strict';
import { BuscaProcessosClient } from '@buscaprocessos/sdk';
const client = new BuscaProcessosClient({apiKey:'test',baseUrl:process.argv[1]});
assert.equal((await client.consultarSaldo()).data.credits,12);
assert.equal((await client.listarProcessosPorDocumento({cpfCnpj:'00000000000191'})).data.done,true);
await client.consultarProcessoPorCnj('123');
await client.listarMovimentacoesCnj('123');
await client.obterResumoEnvolvido({cpfCnpj:'demo'});
await client.consultarMandadosPrisao({cpf:'demo'});
await client.listarPrecatorios();
await client.listarIntimacoesOab({uf:'SP',numero:'123456',desde:'2026-01-01'});
await client.criarMonitoramentoProcesso({demo:true});
await client.criarRadarNovosProcessos({demo:true});
await assert.rejects(client.request('/error'),{status:401});
""",base],check=True)
    server.shutdown()
PY
