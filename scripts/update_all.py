#!/usr/bin/env python3
"""Via Dupla — Segurança na Rota
Coleta automática de notícias/ocorrências rodoviárias e clima nas rotas.

- Notícias: Google News RSS (busca automática por acidentes, bloqueios,
  interdições e obras nos eixos monitorados).
- Clima: Open-Meteo (gratuito, sem chave de API).
- Saída: data/noticias.json, data/clima.json, data/meta.json

Somente biblioteca padrão do Python — roda direto no GitHub Actions.
"""

from __future__ import annotations

import html
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
TZ_BR = timezone(timedelta(hours=-3))  # horário de Brasília

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36 ViaDuplaSegurancaNaRota/1.0"
)


# ---------------------------------------------------------------------------
# Utilidades
# ---------------------------------------------------------------------------

def agora() -> datetime:
    return datetime.now(TZ_BR)


def baixar(url: str, timeout: int = 30) -> bytes:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/rss+xml,application/xml,text/xml,*/*",
            "Accept-Language": "pt-BR,pt;q=0.9",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def sem_acentos(texto: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFKD", texto) if not unicodedata.combining(c)
    ).lower()


def salvar_json(nome: str, payload: dict) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    caminho = DATA_DIR / nome
    caminho.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"  ✔ {nome} ({caminho.stat().st_size} bytes)")


# ---------------------------------------------------------------------------
# Notícias (Google News RSS)
# ---------------------------------------------------------------------------

QUERIES = [
    # por eixo monitorado
    '"BR-116" (acidente OR bloqueio OR interdição OR lentidão) when:5d',
    '"BR-277" (acidente OR bloqueio OR interdição OR serra do mar) when:5d',
    '"BR-153" (acidente OR bloqueio OR interdição) when:5d',
    '"BR-369" (acidente OR bloqueio OR interdição) when:5d',
    '"BR-376" (acidente OR bloqueio OR interdição) when:5d',
    '"BR-476" (acidente OR bloqueio OR interdição) when:5d',
    '"BR-381" (acidente OR bloqueio OR fernão dias) when:5d',
    '"PR-423" (acidente OR obras OR trânsito) when:5d',
    '"PR-151" (acidente OR bloqueio OR interdição) when:5d',
    # gerais / concessionárias / carga perigosa
    'PRF acidente Paraná when:3d',
    'PRF acidente "Santa Catarina" rodovia when:3d',
    'acidente rodovia "São Paulo" PRF when:3d',
    'bloqueio rodovia Sul when:3d',
    'acidente serra do mar when:3d',
    '"fernão dias" acidente OR lentidão when:3d',
    'bandeirantes OR anhanguera trânsito acidente when:3d',
    '"carga perigosa" OR "produto perigoso" acidente when:5d',
    'caminhão tombo OR tombamento rodovia when:3d',
    '"EPR Litoral Pioneiro" when:7d',
    '"Via Araucária" when:7d',
]

# fallback simplificado caso a busca com parênteses não retorne nada
QUERIES_FALLBACK = {
    q: re.sub(r"\([^)]*\)", "acidente", q).replace("  ", " ").strip() for q in QUERIES
}

PALAVRAS_CRITICAS = [
    "morte", "mortos", "morto", "obito", "obitos", "ferido grave", "feridos graves",
    "feridas graves", "explosao", "incendio", "vazamento", "capotamento",
    "colisao frontal", "atropelamento", "soterrado", "desabamento", "despencou",
    "colisao entre", "carga perigosa", "produto perigoso", "vitima fatal",
    "tragedia", "morre", "morrem",
]
PALAVRAS_ALTAS = [
    "acidente", "colisao", "interdicao", "interditada", "interditado", "bloqueio",
    "bloqueada", "bloqueado", "pista fechada", "deslizamento", "alagamento",
    "tombo", "tombamento", "transbordo", "queda de carga", "ponte", "desvio",
    "retentiva", "fiscalizacao", "operacao policial",
]
PALAVRAS_MEDIAS = [
    "lentidao", "transito lento", "congestionamento", "obras", "pare e siga",
    "chuva", "neblina", "nevoeiro", "vento", "temporal", "retencao", "fluxo",
]

MAPA_EIXOS_TEXTO = {
    "serra do mar": "BR-277",
    "fernao dias": "BR-381",
    "fernão dias": "BR-381",
    "bandeirantes": "SP-348",
    "anhanguera": "SP-330",
    "regis bittencourt": "BR-116",
    "dutra": "BR-116",
    "via do cafe": "BR-153",
    "bento goncalves": "BR-376",
    "tamoios": "SP-99",
}

REGEX_EIXO = re.compile(r"\b(BR|PR|SP|SC|RS|MG)\s?-?(\d{3})\b", re.IGNORECASE)


def classificar_severidade(texto: str) -> str:
    t = sem_acentos(texto)
    if any(p in t for p in ("simulado", "simulacao", "simulacro", "treinamento")):
        return "medio"  # exercício/treinamento não é ocorrência real
    for p in PALAVRAS_CRITICAS:
        if p in t:
            return "critico"
    for p in PALAVRAS_ALTAS:
        if p in t:
            return "alto"
    for p in PALAVRAS_MEDIAS:
        if p in t:
            return "medio"
    return "baixo"


def extrair_eixos(texto: str) -> list[str]:
    t = sem_acentos(texto)
    eixos: list[str] = []
    for uf, num in REGEX_EIXO.findall(texto):
        eixo = f"{uf.upper()}-{num}"
        if eixo not in eixos:
            eixos.append(eixo)
    for chave, eixo in MAPA_EIXOS_TEXTO.items():
        if chave in t and eixo not in eixos:
            eixos.append(eixo)
    return eixos[:4]


def limpar_html(fragmento: str) -> str:
    texto = re.sub(r"<[^>]+>", " ", fragmento or "")
    texto = html.unescape(html.unescape(texto))  # tira &amp;nbsp; e cia
    texto = texto.replace("\xa0", " ").replace("&nbsp;", " ")
    return re.sub(r"\s+", " ", texto).strip()


def coletar_noticias() -> dict:
    print("▸ Coletando notícias (Google News RSS)...")
    itens: list[dict] = []
    vistos: set[str] = set()

    def buscar(query: str) -> list[dict]:
        url = (
            "https://news.google.com/rss/search?q="
            + urllib.parse.quote(query)
            + "&hl=pt-BR&gl=BR&ceid=BR:pt-419"
        )
        try:
            xml = baixar(url)
        except Exception as exc:  # noqa: BLE001
            print(f"  ⚠ falha na busca {query!r}: {exc}")
            return []
        try:
            raiz = ET.fromstring(xml)
        except ET.ParseError as exc:
            print(f"  ⚠ RSS inválido para {query!r}: {exc}")
            return []
        encontrados = []
        for item in raiz.findall("./channel/item")[:10]:
            titulo = (item.findtext("title") or "").strip()
            link = (item.findtext("link") or "").strip()
            fonte = (item.findtext("source") or "").strip()
            bruto_data = (item.findtext("pubDate") or "").strip()
            resumo = limpar_html(item.findtext("description") or "")
            # a descrição do Google News repete o título (sem " - fonte") + a fonte
            base = limpar_html(titulo).split(" - ")[0].strip()
            if base and sem_acentos(resumo).lower().startswith(sem_acentos(base).lower()):
                resumo = resumo[len(base):]
            if fonte:
                resumo = re.sub(re.escape(fonte), " ", resumo, flags=re.IGNORECASE)
            resumo = re.sub(r"\s+", " ", resumo).strip(" \t•-–—|.·")
            resumo = resumo[:240].strip()
            if not titulo:
                continue
            try:
                pub = parsedate_to_datetime(bruto_data).astimezone(TZ_BR)
            except Exception:  # noqa: BLE001
                pub = agora()
            encontrados.append(
                {
                    "titulo": titulo,
                    "link": link,
                    "fonte": fonte or "Google News",
                    "publicado_em": pub.isoformat(),
                    "resumo": resumo,
                }
            )
        return encontrados

    for query in QUERIES:
        achados = buscar(query)
        if not achados and query in QUERIES_FALLBACK:
            achados = buscar(QUERIES_FALLBACK[query])
        for item in achados:
            chave = sem_acentos(item["titulo"])[:120]
            chave = re.sub(r"[^a-z0-9 ]", "", chave).strip()
            if not chave or chave in vistos:
                continue
            vistos.add(chave)
            texto_busca = f'{item["titulo"]} {item["resumo"]}'
            item["severidade"] = classificar_severidade(texto_busca)
            item["eixos"] = extrair_eixos(texto_busca)
            itens.append(item)
        time.sleep(0.4)

    itens.sort(key=lambda x: x["publicado_em"], reverse=True)
    itens = itens[:150]

    estatisticas = {"critico": 0, "alto": 0, "medio": 0, "baixo": 0}
    for item in itens:
        estatisticas[item["severidade"]] += 1

    print(f"  ✔ {len(itens)} notícias únicas | {estatisticas}")
    return {
        "atualizado_em": agora().isoformat(),
        "estatisticas": estatisticas,
        "itens": itens,
    }


# ---------------------------------------------------------------------------
# Clima (Open-Meteo)
# ---------------------------------------------------------------------------

CODIGOS_CLIMA = {
    0: ("Céu limpo", "☀️"), 1: ("Predominantemente limpo", "🌤️"),
    2: ("Parcialmente nublado", "⛅"), 3: ("Encoberto", "☁️"),
    45: ("Nevoeiro", "🌫️"), 48: ("Nevoeiro com geada", "🌫️"),
    51: ("Chuvisco fraco", "🌦️"), 53: ("Chuvisco", "🌦️"), 55: ("Chuvisco forte", "🌧️"),
    56: ("Chuvisco congelante", "🌧️"), 57: ("Chuvisco congelante forte", "🌧️"),
    61: ("Chuva fraca", "🌦️"), 63: ("Chuva", "🌧️"), 65: ("Chuva forte", "🌧️"),
    66: ("Chuva congelante", "🌧️"), 67: ("Chuva congelante forte", "🌧️"),
    71: ("Neve fraca", "🌨️"), 73: ("Neve", "🌨️"), 75: ("Neve forte", "❄️"),
    77: ("Grãos de neve", "❄️"),
    80: ("Pancadas de chuva", "🌦️"), 81: ("Pancadas de chuva", "🌧️"),
    82: ("Pancadas de chuva fortes", "⛈️"), 85: ("Pancadas de neve", "🌨️"),
    86: ("Pancadas de neve fortes", "❄️"),
    95: ("Tempestade", "⛈️"), 96: ("Tempestade com granizo", "⛈️"),
    99: ("Tempestade forte com granizo", "⛈️"),
}


def alerta_clima(dados: dict) -> str | None:
    vento = dados.get("vento_kmh") or 0
    prob_chuva = dados.get("prob_chuva") or 0
    chuva = dados.get("chuva_mm") or 0
    temp = dados.get("temp") or 0
    codigo = dados.get("codigo") or 0
    if codigo in (95, 96, 99):
        return "Tempestade na região — reduza a velocidade e avalie parada segura"
    if vento >= 45:
        return "Vento forte — atenção redobrada com carga perigosa e carretas"
    if chuva >= 8 or prob_chuva >= 85:
        return "Chuva forte prevista — pista escorregadia, aumente a distância"
    if prob_chuva >= 65:
        return "Chance alta de chuva — atenção em curvas e serras"
    if temp >= 35:
        return "Calor extremo — verifique pneus, freios e temperatura do motor"
    return None


def coletar_clima(cidades: list[dict]) -> dict:
    print("▸ Coletando clima (Open-Meteo)...")
    resultado = []
    for cidade in cidades:
        params = (
            f"latitude={cidade['lat']}&longitude={cidade['lon']}"
            "&current=temperature_2m,relative_humidity_2m,apparent_temperature,"
            "precipitation,weather_code,wind_speed_10m"
            "&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,"
            "precipitation_sum,wind_speed_10m_max"
            "&timezone=America%2FSao_Paulo&forecast_days=2"
        )
        url = f"https://api.open-meteo.com/v1/forecast?{params}"
        try:
            payload = json.loads(baixar(url))
        except Exception as exc:  # noqa: BLE001
            print(f"  ⚠ falha no clima de {cidade['cidade']}: {exc}")
            continue
        atual = payload.get("current", {})
        diario = payload.get("daily", {})
        codigo = int(atual.get("weather_code", 0))
        descricao, icone = CODIGOS_CLIMA.get(codigo, ("Condição indefinida", "🌡️"))
        dados = {
            "cidade": cidade["cidade"],
            "uf": cidade["uf"],
            "temp": atual.get("temperature_2m"),
            "sensacao": atual.get("apparent_temperature"),
            "umidade": atual.get("relative_humidity_2m"),
            "chuva_mm": atual.get("precipitation"),
            "vento_kmh": atual.get("wind_speed_10m"),
            "codigo": codigo,
            "condicao": descricao,
            "icone": icone,
            "max": (diario.get("temperature_2m_max") or [None])[0],
            "min": (diario.get("temperature_2m_min") or [None])[0],
            "prob_chuva": (diario.get("precipitation_probability_max") or [None])[0],
            "chuva_prevista_mm": (diario.get("precipitation_sum") or [None])[0],
            "vento_max": (diario.get("wind_speed_10m_max") or [None])[0],
        }
        dados["alerta"] = alerta_clima(dados)
        resultado.append(dados)
        time.sleep(0.2)

    print(f"  ✔ clima de {len(resultado)} cidades")
    return {"atualizado_em": agora().isoformat(), "cidades": resultado}


# ---------------------------------------------------------------------------
# Rotinas principal
# ---------------------------------------------------------------------------

def main() -> int:
    print(f"Via Dupla — atualização {agora().isoformat()}")
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    rotas = json.loads((DATA_DIR / "rotas.json").read_text(encoding="utf-8"))

    falhas = 0

    try:
        dados = coletar_noticias()
        # mantém apenas notícias que citam alguma BR/rodovia das rotas
        interesse = {e["id"] for e in rotas.get("eixos", [])}
        for r in rotas.get("rotas", []):
            interesse.update(r.get("eixos", []))
        antes = len(dados["itens"])
        dados["itens"] = [
            i for i in dados["itens"]
            if any(e in interesse for e in i.get("eixos", []))
        ]
        estatisticas = {"critico": 0, "alto": 0, "medio": 0, "baixo": 0}
        for i in dados["itens"]:
            estatisticas[i["severidade"]] += 1
        dados["estatisticas"] = estatisticas
        print(f"  ✔ filtro por BRs das rotas: {antes} → {len(dados['itens'])} notícias")
        salvar_json("noticias.json", dados)
    except Exception as exc:  # noqa: BLE001
        falhas += 1
        print(f"  ✗ falha total em notícias: {exc}")

    try:
        salvar_json("clima.json", coletar_clima(rotas.get("cidades", [])))
    except Exception as exc:  # noqa: BLE001
        falhas += 1
        print(f"  ✗ falha total em clima: {exc}")

    meta = {
        "atualizado_em": agora().isoformat(),
        "proxima_atualizacao_em": (agora() + timedelta(minutes=10)).isoformat(),
        "intervalo_minutos": 10,
        "fontes": ["Google News RSS", "Open-Meteo"],
        "falhas": falhas,
    }
    salvar_json("meta.json", meta)
    print("Concluído.")
    return 0 if falhas < 2 else 1


if __name__ == "__main__":
    sys.exit(main())
