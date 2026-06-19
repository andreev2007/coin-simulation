#!/usr/bin/env python3
"""
Сборка .docx без внешних зависимостей (только stdlib).
Использование: python scripts/build_docx.py
"""

from __future__ import annotations

import re
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "docs" / "otchet_google_docs.md"
OUT = ROOT / "docs" / "otchet.docx"

WNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"

SEP = re.compile(r"^=+$")
H2 = re.compile(r"^(\d+\.\d+)\s+(.+)$")
FIG = re.compile(r"^Рис\.\s*\d+", re.I)
BULLET = re.compile(r"^[•\-—]\s*")
NUM_ITEM = re.compile(r"^(\d+)[\).]\s+")


def p_text(text: str, bold: bool = False, italic: bool = False, size: int = 28) -> str:
    """size in half-points (28 = 14pt)"""
    text = escape(text)
    b1, b2 = ("<w:b/>", "") if bold else ("", "")
    i1, i2 = ("<w:i/>", "") if italic else ("", "")
    return f"""<w:p>
  <w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr>
  <w:r><w:rPr>{b1}{i1}<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="{size}"/></w:rPr>
  <w:t xml:space="preserve">{text}</w:t></w:r>
</w:p>"""


def p_heading(text: str, level: int = 1) -> str:
    text = escape(text)
    size = 32 if level == 1 else 28
    return f"""<w:p>
  <w:pPr><w:pStyle w:val="Heading{level}"/><w:spacing w:before="240" w:after="120"/></w:pPr>
  <w:r><w:rPr><w:b/><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="{size}"/></w:rPr>
  <w:t xml:space="preserve">{text}</w:t></w:r>
</w:p>"""


def p_bullet(text: str) -> str:
    text = escape(BULLET.sub("", text))
    return f"""<w:p>
  <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>
  <w:spacing w:after="80"/></w:pPr>
  <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="28"/></w:rPr>
  <w:t xml:space="preserve">{text}</w:t></w:r>
</w:p>"""


def build_body(lines: list[str]) -> str:
    parts: list[str] = []
    i = 0
    first = True

    while i < len(lines):
        line = lines[i]
        s = line.strip()
        if not s:
            i += 1
            continue

        if SEP.match(s):
            i += 1
            if i < len(lines) and not SEP.match(lines[i].strip()):
                parts.append(p_heading(lines[i].strip(), 1))
                i += 1
            if i < len(lines) and SEP.match(lines[i].strip()):
                i += 1
            continue

        if first:
            parts.append(p_text(s, bold=True, size=36))
            first = False
            i += 1
            continue

        if s.isupper() and len(s) < 45 and " " in s:
            parts.append(p_heading(s, 1))
            i += 1
            continue

        if H2.match(s):
            parts.append(p_heading(s, 2))
            i += 1
            continue

        if FIG.match(s):
            parts.append(p_text(s, italic=True))
            i += 1
            continue

        if BULLET.match(s):
            parts.append(p_bullet(s))
            i += 1
            continue

        if NUM_ITEM.match(s) and not s.startswith("20"):
            parts.append(p_text(NUM_ITEM.sub("", s)))
            i += 1
            continue

        parts.append(p_text(s))
        i += 1

    return "\n".join(parts)


CONTENT_TYPES = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
</Types>"""

RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""

DOC_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
</Relationships>"""

STYLES = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="{WNS}">
  <w:style w:type="paragraph" w:styleId="Normal" w:default="1">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="28"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:rPr><w:b/><w:sz w:val="32"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:rPr><w:b/><w:sz w:val="28"/></w:rPr>
  </w:style>
</w:styles>"""

NUMBERING = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="{WNS}">
  <w:abstractNum w:abstractNumId="0">
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="•"/>
      <w:lvlJc w:val="left"/>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
</w:numbering>"""


def main() -> None:
    lines = SRC.read_text(encoding="utf-8").splitlines()
    body = build_body(lines)
    document = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="{WNS}"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
{body}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="1701" w:header="708" w:footer="708"/>
    </w:sectPr>
  </w:body>
</w:document>"""

    OUT.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", CONTENT_TYPES)
        z.writestr("_rels/.rels", RELS)
        z.writestr("word/_rels/document.xml.rels", DOC_RELS)
        z.writestr("word/styles.xml", STYLES)
        z.writestr("word/numbering.xml", NUMBERING)
        z.writestr("word/document.xml", document)

    print(f"Сохранено: {OUT} ({OUT.stat().st_size // 1024} КБ)")


if __name__ == "__main__":
    main()
