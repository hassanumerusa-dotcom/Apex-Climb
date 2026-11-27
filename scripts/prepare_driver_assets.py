import os
from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_FRONT = os.path.join(ROOT, "public/assets/aistudio/IMG_20261119_124701_977_921a0988.jpg")
OUT_FRONT = os.path.join(ROOT, "public/assets/driver_front.jpg")
OUT_OVAL = os.path.join(ROOT, "public/assets/driver_head_right.png")


def make_front_portrait():
    img = ImageOps.exif_transpose(Image.open(SRC_FRONT)).convert("RGB")
    w, h = img.size
    # Clean centered portrait crop minimizing dark surrounding background while keeping full head & shoulders
    x0 = int(w * 0.16)
    x1 = int(w * 0.84)
    y0 = int(h * 0.20)
    y1 = int(h * 0.88)
    cropped = img.crop((x0, y0, x1, y1))
    cw, ch = cropped.size
    target_w = 540
    target_h = round(ch * (target_w / cw))
    resized = cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)
    resized.save(OUT_FRONT, quality=92, optimize=True)
    print(f"Saved clean front portrait: {OUT_FRONT} ({target_w}x{target_h})")


def make_clean_oval_head():
    """
    Produces a clean, unstretched oval driver face cutout directly from the original front portrait.
    Removes all dark/black surrounding background tiles while preserving 100% of the person's exact
    facial shape, proportions, eyes, eyebrows, nose, lips, beard, and jawline.
    """
    img = ImageOps.exif_transpose(Image.open(SRC_FRONT)).convert("RGBA")
    w, h = img.size

    # Strictly equal X/Y scale crop centered on the face (hair crown down to chin)
    # Tight enough around temples/cheeks so zero dark floor tiles remain inside the oval!
    cy = h * 0.518
    cx = w * 0.502
    crop_h = h * 0.495
    crop_w = crop_h * 0.78  # natural oval face width-to-height ratio in original pixel units

    x0 = int(round(cx - crop_w / 2))
    x1 = int(round(cx + crop_w / 2))
    y0 = int(round(cy - crop_h / 2))
    y1 = int(round(cy + crop_h / 2))
    cropped = img.crop((x0, y0, x1, y1))

    target_w = 312
    target_h = 400
    resized = cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)

    # Anti-aliased supersampled oval alpha mask with subtle edge feathering
    ss = 4
    mask_hi = Image.new("L", (target_w * ss, target_h * ss), 0)
    draw = ImageDraw.Draw(mask_hi)
    pad_x = int(target_w * ss * 0.04)
    pad_y = int(target_h * ss * 0.03)
    draw.ellipse([pad_x, pad_y, target_w * ss - pad_x, target_h * ss - pad_y], fill=255)
    mask = mask_hi.resize((target_w, target_h), Image.Resampling.LANCZOS)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=1.2))

    resized.putalpha(mask)
    resized.save(OUT_OVAL, optimize=True)
    print(f"Saved clean oval driver face: {OUT_OVAL} ({target_w}x{target_h})")


def make_launcher_icons():
    sizes = {
        "mipmap-mdpi": 48,
        "mipmap-hdpi": 72,
        "mipmap-xhdpi": 96,
        "mipmap-xxhdpi": 144,
        "mipmap-xxxhdpi": 192,
    }
    base = Image.new("RGBA", (512, 512), (15, 23, 42, 255))
    draw = ImageDraw.Draw(base)
    for y in range(512):
        t = y / 511.0
        r = int(29 * (1 - t) + 147 * t)
        g = int(78 * (1 - t) + 197 * t)
        b = int(216 * (1 - t) + 253 * t)
        draw.line([(0, y), (512, y)], fill=(r, g, b, 255))

    draw.ellipse([350, 65, 445, 160], fill=(254, 240, 138, 255))
    draw.polygon([(0, 340), (140, 290), (310, 320), (512, 245), (512, 512), (0, 512)], fill=(120, 53, 15, 255))
    draw.line([(0, 340), (140, 290), (310, 320), (512, 245)], fill=(22, 163, 74, 255), width=24)

    draw.polygon([(115, 260), (145, 200), (275, 188), (370, 222), (390, 260)], fill=(225, 29, 72, 255))
    draw.line([(130, 236), (378, 236)], fill=(251, 191, 36, 255), width=10)
    for wx in (175, 330):
        draw.ellipse([wx - 42, 238, wx + 42, 322], fill=(15, 23, 42, 255))
        draw.ellipse([wx - 24, 256, wx + 24, 304], fill=(251, 191, 36, 255))

    mask = Image.new("L", (512, 512), 0)
    mdraw = ImageDraw.Draw(mask)
    mdraw.rounded_rectangle([0, 0, 511, 511], radius=96, fill=255)
    base.putalpha(mask)

    for folder, sz in sizes.items():
        out_dir = os.path.join(ROOT, "android/res", folder)
        os.makedirs(out_dir, exist_ok=True)
        icon = base.resize((sz, sz), Image.Resampling.LANCZOS)
        icon.save(os.path.join(out_dir, "ic_launcher.png"), optimize=True)
    print("Generated Android mipmap launcher icons.")


if __name__ == "__main__":
    make_front_portrait()
    make_clean_oval_head()
    make_launcher_icons()
