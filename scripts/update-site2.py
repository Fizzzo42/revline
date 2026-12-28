p = "public/content/pages/about.json"
s = open(p).read()
old = 'counter\\">11</h3>'
print("counter found", s.count(old))
s = s.replace(old, 'counter\\">12</h3>')
open(p, "w").write(s)
p = "src/content/types.ts"
s = open(p).read()
needle = "image?: string;\n}"
print("types found", needle in s)
if "github?: string" not in s:
    s = s.replace(needle, "image?: string;\n  /** optional source repository link shown on the card */ github?: string;\n}", 1)
open(p, "w").write(s)
