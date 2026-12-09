import csv
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps


OUT = Path(__file__).resolve().parent
REPO = OUT.parents[1]
PUBLIC = REPO / "frontend" / "public"
FONTS = Path("C:/Windows/Fonts")
BG = "#f3f5f2"
TEXT = "#1b2825"
MUTED = "#4c5b54"
ACCENT = "#235445"
FRAME = "#dadee0"


def font(size, bold=False):
    windows_font = FONTS / ("segoeuib.ttf" if bold else "segoeui.ttf")
    if windows_font.is_file():
        return ImageFont.truetype(str(windows_font), size)
    try:
        return ImageFont.truetype("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf", size)
    except OSError:
        return ImageFont.load_default(size=size)


def read_csv(name):
    with (OUT / name).open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def filename(url):
    assert url.startswith("/") and not url.startswith("//") and ".." not in url.split("/")
    return PUBLIC / url[1:]


def put_image(sheet, url, bounds):
    left, top, right, bottom = bounds
    draw = ImageDraw.Draw(sheet)
    draw.rectangle(bounds, fill="#e9edef")
    if not url:
        draw.text((left + 12, top + 12), "No image", font=font(15), fill=MUTED)
        return
    with Image.open(filename(url)) as raw:
        contained = ImageOps.contain(ImageOps.exif_transpose(raw).convert("RGB"), (right - left, bottom - top), Image.Resampling.LANCZOS)
        sheet.paste(contained, (left + (right - left - contained.width) // 2, top + (bottom - top - contained.height) // 2))


def wrapped(draw, text, at, size, width, *, bold=False, color=TEXT):
    chosen = font(size, bold)
    line = ""
    lines = []
    for word in text.split():
        proposed = f"{line} {word}".strip()
        if line and draw.textlength(proposed, font=chosen) > width:
            lines.append(line)
            line = word
        else:
            line = proposed
    if line:
        lines.append(line)
    for index, value in enumerate(lines):
        draw.text((at[0], at[1] + (size + 3) * index), value, font=chosen, fill=color)
    return len(lines)


def heading(draw, title, subtitle, width):
    draw.text((34, 20), title, font=font(33, True), fill=TEXT)
    draw.text((35, 67), subtitle, font=font(16), fill=MUTED)
    draw.line((34, 102, width - 34, 102), fill=ACCENT, width=2)


def draw_card(sheet, row, left, top, width, image_height):
    draw = ImageDraw.Draw(sheet)
    height = image_height + 65
    draw.rounded_rectangle((left, top, left + width, top + height), radius=9, fill="white", outline=FRAME)
    put_image(sheet, row["First usable local picker URL"], (left + 6, top + 6, left + width - 6, top + image_height))
    wrapped(draw, row["Card title"], (left + 9, top + image_height + 7), 16, width - 18, bold=True)
    if not row["Production availability"].startswith("Production default"):
        draw.text((left + 9, top + height - 21), "Optional trial setting", font=font(12), fill=ACCENT)


def save(sheet, name):
    sheet.save(OUT / name, "JPEG", quality=91, optimize=True, subsampling=0)
    return name


pickers = read_csv("picker-images.csv")
references = read_csv("render-references.csv")
coverage = json.loads((OUT / "summary.json").read_text(encoding="utf-8"))
checked_urls = set(
    [row["First usable local picker URL"] for row in pickers]
    + [row["Render candidate URL"] for row in references if row["Hydrated reference file"] == "image"]
    + [row["Saved placement artwork URL"] for row in references if row["Hydrated reference file"] == "no URL"]
) - {""}
for url in checked_urls:
    with Image.open(filename(url)) as opened:
        opened.verify()

groups = (
    ("Archetype variant image", "archetype-variants"),
    ("Classroom hero render", "classroom-heroes"),
    ("Other curated or published image", "other-published-cards"),
)
group_rows = {label: [row for row in pickers if row["Image source type"] == label] for label, _ in groups}
assert sum(map(len, group_rows.values())) == len(pickers)

overview = Image.new("RGB", (1320, 895), BG)
draw = ImageDraw.Draw(overview)
heading(draw, "January building picker", "Compare the three image source types used by the current catalogue", overview.width)
for index, (title, _) in enumerate(groups):
    y = 119 + index * 253
    rows = group_rows[title]
    draw.text((35, y), f"{title}  ·  {len(rows)} choices", font=font(20, True), fill=ACCENT)
    samples = [rows[i] for i in (0, len(rows) // 4, len(rows) // 2, 3 * len(rows) // 4, len(rows) - 1)]
    for col, row in enumerate(samples):
        draw_card(overview, row, 35 + col * 253, y + 32, 237, 130)
overview_name = save(overview, "picker-style-comparison.jpg")

pages = []
for label, slug in groups:
    rows = group_rows[label]
    per_page = 25
    for start in range(0, len(rows), per_page):
        page_rows = rows[start : start + per_page]
        row_count = (len(page_rows) + 4) // 5
        page = Image.new("RGB", (1320, 123 + row_count * 196), BG)
        draw = ImageDraw.Draw(page)
        heading(draw, label, f"{len(rows)} choices  ·  Cards {start + 1}–{start + len(page_rows)}", page.width)
        for index, row in enumerate(page_rows):
            draw_card(page, row, 35 + (index % 5) * 253, 114 + (index // 5) * 196, 237, 122)
        pages.append(save(page, f"picker-{slug}-{start // per_page + 1}.jpg"))

gaps = [row for row in references if row["Reference selection tier"] == "No nominated reference"]
assert len(gaps) == 3
picker_by_id = {row["Placement ID"]: row for row in pickers}
gap_sheet = Image.new("RGB", (1320, 1050), BG)
draw = ImageDraw.Draw(gap_sheet)
heading(draw, "Three registered images the renderer skips", "Existing release assets beside the current picker cards", gap_sheet.width)
for index, row in enumerate(gaps):
    pick = picker_by_id[row["Placement ID"]]
    y = 119 + index * 306
    draw.text((35, y), row["Card title"], font=font(23, True), fill=TEXT)
    draw.text((36, y + 34), "Current picker image", font=font(16, True), fill=ACCENT)
    draw.text((655, y + 34), "Existing exact placement artwork", font=font(16, True), fill=ACCENT)
    put_image(gap_sheet, pick["First usable local picker URL"], (35, y + 60, 635, y + 261))
    put_image(gap_sheet, row["Saved placement artwork URL"], (654, y + 60, 1285, y + 261))
    draw.text((36, y + 269), f"Model SHA-256  {row['Model revision'][:16]}…", font=font(14), fill=MUTED)
    draw.text((655, y + 269), f"Artwork SHA-256  {row['Saved placement artwork SHA-256'][:16]}…", font=font(14), fill=MUTED)
gap_sheet_name = save(gap_sheet, "render-reference-gaps.jpg")

print(json.dumps({
    "auditCheckout": coverage["checkout"],
    "decodedImageAssets": len(checked_urls),
    "styleComparison": overview_name,
    "pickerSheets": pages,
    "referenceGapSheet": gap_sheet_name,
}, indent=2))
