#!/usr/bin/env python
"""Calcula métricas de validação HTML para uma squad."""

import json
import os
import subprocess
import sys
from datetime import datetime
from pathlib import Path


def run_html_validate(html_path: str) -> dict:
    """
    Executa html-validate e retorna contagem de erros/avisos.

    Usa a opção correta: --formatter json
    e considera a saída JSON mesmo quando o processo retorna código != 0.
    """
    metrics = {
        "html_errors": 0,
        "html_warnings": 0,
    }

    command = ["html-validate", "--formatter", "json", html_path]
    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            check=False,
        )

        output = (result.stdout or "").strip()

        # Se não houve saída, loga o erro e retorna métrica zerada
        if not output:
            if result.stderr:
                print(f"[WARN] Erro ao validar {html_path}: {result.stderr}")
            return metrics

        try:
            data = json.loads(output)
        except json.JSONDecodeError:
            print(f"[WARN] Saída não JSON ao validar {html_path}")
            return metrics

        # html-validate com formatter json normalmente retorna:
        # { "results": [ { "messages": [ ... ] } ] }
        messages = []

        if isinstance(data, list):
            # fallback, caso a CLI retorne lista diretamente
            messages = data
        elif isinstance(data, dict):
            results = data.get("results", [])
            if isinstance(results, list):
                for res in results:
                    msgs = res.get("messages", [])
                    if isinstance(msgs, list):
                        messages.extend(msgs)

        for msg in messages:
            sev = msg.get("severity")
            # versões antigas podem usar número, novas usam string
            if sev == 2 or sev == "error":
                metrics["html_errors"] += 1
            elif sev == 1 or sev == "warning":
                metrics["html_warnings"] += 1

    except FileNotFoundError:
        print("[WARN] html-validate não está instalado; validação ignorada.")
    except Exception as e:
        print(f"[EXCEPTION] Falha ao rodar html-validate em {html_path}: {e}")

    return metrics


def analyze_page(squad_path: Path, html_file: Path) -> dict:
    """Analisa uma página HTML e retorna suas métricas básicas."""
    metrics = {
        "html_errors": 0,
        "html_warnings": 0,
        "file_size_html": 0,
    }

    if html_file.exists():
        # tamanho do arquivo HTML
        metrics["file_size_html"] = html_file.stat().st_size

        # validação sintática com html-validate
        hv_metrics = run_html_validate(str(html_file))
        metrics.update(hv_metrics)

    return metrics


def analyze_squad(squad_path: str) -> dict:
    """Analisa todos os arquivos HTML diretamente contidos na squad."""
    data = {
        "squad": Path(squad_path).name,
        "timestamp": datetime.now().isoformat(),
        "pages": {},
    }

    squad_directory = Path(squad_path)
    if not squad_directory.is_dir():
        print(f"[WARN] Pasta não encontrada: {squad_path}")
        return data

    for html_file in sorted(squad_directory.glob("*.html")):
        page_name = html_file.stem
        data["pages"][page_name] = analyze_page(squad_directory, html_file)

    return data


def main():
    if len(sys.argv) != 2:
        print("Uso: python scripts/analyze_squad.py squads/squad-X")
        sys.exit(1)

    squad_path = sys.argv[1]
    metrics = analyze_squad(squad_path)

    squad_name = Path(squad_path).name
    out_file = f"metrics-{squad_name}.json"
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2, ensure_ascii=False)

    print(f"📊 Métricas salvas em {out_file}")


if __name__ == "__main__":
    main()
