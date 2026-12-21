# Makes a static export work from any folder: relative asset paths, _next -> nx
# (some hosts refuse paths that start with "_"), and <page>.html.txt copies of each
# page's data file for client-side navigation between ./<page>.html links.
import pathlib, shutil, sys

root = pathlib.Path(sys.argv[1])
for f in root.rglob("*"):
    if f.suffix not in (".html", ".txt", ".js", ".css"):
        continue
    s = f.read_text(encoding="utf-8")
    o = s
    if f.suffix == ".css":
        s = s.replace("url(/_next/static/media/", "url(../media/")
    else:
        s = s.replace('"/_next/', '"./nx/').replace('\\"/_next/', '\\"./nx/')
        for asset in ("favicon.ico", "hss-logo.png", "hss-mark.png"):
            s = s.replace(f'"/{asset}', f'"./{asset}').replace(f'\\"/{asset}', f'\\"./{asset}')
    if s != o:
        f.write_text(s, encoding="utf-8")
shutil.move(str(root / "_next"), str(root / "nx"))
for t in list(root.glob("*.txt")):
    shutil.copy(t, root / f"{t.stem}.html.txt")
