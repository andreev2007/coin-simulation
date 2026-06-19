#!/usr/bin/env python3
"""Конвертация docs/otchet_google_docs.md → docs/otchet.docx"""

from __future__ import annotations

import re
import sys
from pathlib import Path

try:
    from docx import Document
    from docx.enum.text import WD_LINE_SPACING
    from docx.shared import Cm, Pt
except ImportError as e:
    raise SystemExit("Установите: pip install python-docx") from e

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "docs" / "otchet_google_docs.md"
OUT = ROOT / "docs" / "otchet.docx"

SEP = re.compile(r"^=+$")
H2 = re.compile(r"^(\d+\.\d+)\s+(.+)$")
H1_NUM = re.compile(r"^(\d+)\s+([А-ЯA-ZЁ][А-ЯA-ZЁ\s]+)$")
FIG = re.compile(r"^Рис\.\s*\d+", re.I)
BULLET = re.compile(r"^[•\-—]\s*")
NUM_ITEM = re.compile(r"^(\d+)[\).]\s+")


def setup_styles(doc: Document) -> None:
    normal = doc.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal.font.size = Pt(14)
    pf = normal.paragraph_format
    pf.line_spacing_rule = WD_LINE_SPACING.MULTIPLE
    pf.line_spacing = 1.15
    pf.space_after = Pt(6)

    for name, size in [("Title", 18), ("Heading 1", 16), ("Heading 2", 14)]:
        if name in doc.styles:
            s = doc.styles[name]
            s.font.name = "Times New Roman"
            s.font.bold = True
            s.font.size = Pt(size)


def add_para(doc: Document, text: str, style: str | None = None, italic: bool = False):
    p = doc.add_paragraph(style=style)
    run = p.add_run(text.strip())
    run.font.name = "Times New Roman"
    run.font.size = Pt(14 if style != "Title" else 18)
    if italic:
        run.italic = True
    return p


def is_table_row(line: str) -> bool:
    return "───" in line or (
        line.count("  ") >= 2
        and any(
            w in line.lower()
            for w in ("монета", "режим", "steady", "flutter", "теория", "симуляция")
        )
        and not line.startswith("•")
    )


def parse_table_block(lines: list[str]) -> list[list[str]]:
    rows = []
    for line in lines:
        if "───" in line:
            continue
        parts = re.split(r"\s{2,}", line.strip())
        if len(parts) >= 2:
            rows.append(parts)
    return rows


def convert(md_path: Path, out_path: Path) -> None:
    text = md_path.read_text(encoding="utf-8")
    lines = text.splitlines()
    doc = Document()
    setup_styles(doc)

    # Поля как в школьных работах
    for section in doc.sections:
        section.top_margin = Cm(2)
        section.bottom_margin = Cm(2)
        section.left_margin = Cm(3)
        section.right_margin = Cm(1.5)

    i = 0
    title_done = False
    skip_next_sep = False

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        if SEP.match(stripped):
            i += 1
            if i < len(lines) and not SEP.match(lines[i].strip()):
                header = lines[i].strip()
                if H1_NUM.match(header) or header.isupper():
                    add_para(doc, header, style="Heading 1")
                    i += 1
                if i < len(lines) and SEP.match(lines[i].strip()):
                    i += 1
            continue

        if not title_done and i == 0:
            add_para(doc, stripped, style="Title")
            title_done = True
            i += 1
            continue

        if stripped in ("[ФИО]", "[Школа, класс]", "[Дата]") or stripped.startswith("["):
            add_para(doc, stripped)
            i += 1
            continue

        if stripped.isupper() and len(stripped) < 40 and " " in stripped:
            add_para(doc, stripped, style="Heading 1")
            i += 1
            continue

        m2 = H2.match(stripped)
        if m2:
            add_para(doc, stripped, style="Heading 2")
            i += 1
            continue

        if FIG.match(stripped):
            add_para(doc, stripped, italic=True)
            i += 1
            continue

        if BULLET.match(stripped):
            text_b = BULLET.sub("", stripped)
            p = doc.add_paragraph(style="List Bullet")
            run = p.add_run(text_b)
            run.font.name = "Times New Roman"
            run.font.size = Pt(14)
            i += 1
            continue

        mnum = NUM_ITEM.match(stripped)
        if mnum and not stripped.startswith("20"):  # not year
            p = doc.add_paragraph(style="List Number")
            run = p.add_run(NUM_ITEM.sub("", stripped))
            run.font.name = "Times New Roman"
            run.font.size = Pt(14)
            i += 1
            continue

        # Table block
        if is_table_row(stripped):
            block = [stripped]
            j = i + 1
            while j < len(lines) and lines[j].strip() and (
                is_table_row(lines[j].strip()) or "───" in lines[j]
            ):
                block.append(lines[j].strip())
                j += 1
            rows = parse_table_block(block)
            if rows:
                table = doc.add_table(rows=len(rows), cols=len(rows[0]))
                table.style = "Table Grid"
                for ri, row in enumerate(rows):
                    for ci, cell in enumerate(row):
                        if ci < len(table.rows[ri].cells):
                            table.rows[ri].cells[ci].text = cell
                            for par in table.rows[ri].cells[ci].paragraphs:
                                for r in par.runs:
                                    r.font.name = "Times New Roman"
                                    r.font.size = Pt(12)
                doc.add_paragraph()
            i = j
            continue

        add_para(doc, stripped)
        i += 1

    out_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(out_path))
    print(f"Сохранено: {out_path}")


if __name__ == "__main__":
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else SRC
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else OUT
    convert(src, out)
