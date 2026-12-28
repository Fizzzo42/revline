link = '''{p.github && (
                          <a href={p.github} className="more hover link-secondary ms-4 position-relative" style={{ zIndex: 2 }} target="_blank" rel="noopener noreferrer">
                            <i className="uil uil-github"></i> GitHub
                          </a>
                        )}'''
p = "src/sections/AiProjects.tsx"
s = open(p).read()
anchor = """                          Open {p.name} <i className="uil uil-external-link-alt"></i>
                        </a>
"""
print("grid anchor", s.count(anchor))
s = s.replace(anchor, anchor + "                        " + link + "\n", 1)
open(p, "w").write(s)

p = "src/sections/Home.tsx"
s = open(p).read()
anchor2 = """                            Open {p.name} <i className="uil uil-external-link-alt"></i>
                          </a>
"""
print("timeline anchor", s.count(anchor2))
s = s.replace(anchor2, anchor2 + "                          " + link.replace("\n", "\n  ") + "\n", 1)
open(p, "w").write(s)
