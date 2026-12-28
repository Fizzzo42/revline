import json
entry = {
  "worker": "revline",
  "name": "Revline",
  "date": "2026-12-28",
  "category": "Web App",
  "color": "orange",
  "icon": "uil-tachometer-fast-alt",
  "description": "Engine sounds for electric cars: open it in the Tesla browser or on your phone, and GPS speed plus the phone's accelerometer drive synthesized V8, flat-six, V10, V12, turbo rally, rotary and turbine engines with a virtual gearbox.",
  "private": False,
  "url": "https://revline.coolsolutions.ch",
  "github": "https://github.com/Fizzzo42/revline",
  "image": "/assets/img/ai-projects/revline.jpg"
}
for fn in ["public/content/pages/ai-projects.json", "public/content/pages/home.json"]:
    d = json.load(open(fn))
    for s in d["sections"]:
        if s["type"] in ("aiProjectGrid", "aiTimeline"):
            s["items"] = [i for i in s["items"] if i["worker"] != "revline"]
            s["items"].insert(0, dict(entry))
    if fn.endswith("ai-projects.json"):
        d["meta"]["description"] = "All AI projects built by CoolSolutions, from Folio to Revline."
    with open(fn, "w") as f:
        json.dump(d, f, indent=2, ensure_ascii=False)
        f.write("\n")
p = "public/content/pages/about.json"
s = open(p).read()
old = '<h3 class="counter">11</h3>'
print("counter found", s.count(old))
s = s.replace(old, '<h3 class="counter">12</h3>')
open(p, "w").write(s)
p = "src/content/types.ts"
s = open(p).read()
needle = "  image?: string;\n}"
print("types found", needle in s)
if "github?: string" not in s:
    s = s.replace(needle, "  image?: string;\n  /** optional source repository link shown on the card */ github?: string;\n}", 1)
open(p, "w").write(s)
