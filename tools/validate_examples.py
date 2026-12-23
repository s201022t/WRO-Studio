"""Validate bundled synthetic manifests, ZIP references and SHA256; no app execution."""
from pathlib import Path, PurePosixPath
import json, zipfile, hashlib, io
from jsonschema import Draft202012Validator
root=Path(__file__).resolve().parents[1]
types={"wrobot":"robot","wfield":"field","wcal":"calibration","wrun":"run","wproject":"project"}
def check(z,kind,depth=0):
 assert depth<=2
 names=z.namelist()
 assert len(names)==len(set(names)) and len(names)<2000
 assert sum(x.file_size for x in z.infolist())<500*1024**2
 for name in names:
  path=PurePosixPath(name)
  assert not path.is_absolute() and ".." not in path.parts and ":" not in name and "\\" not in name
 assert z.testzip() is None
 m=json.loads(z.read("manifest.json"))
 s=json.loads((root/"schemas"/(kind+".schema.json")).read_text(encoding='utf-8'))
 Draft202012Validator.check_schema(s);Draft202012Validator(s).validate(m)
 for a in m["assets"]:
  b=z.read(a["path"]);assert hashlib.sha256(b).hexdigest()==a["sha256"]
  ext=a["path"].rsplit(".",1)[-1]
  if ext in types:
   with zipfile.ZipFile(io.BytesIO(b)) as child:check(child,types[ext],depth+1)
 if kind=="robot":
  assert {w["side"] for w in m["wheels"]}=={"left","right"}
  assert {s["channel"] for s in m["lineSensors"]}==set(range(4))
  assert all(s["partId"] in {p["id"] for p in m["parts"]} for s in m["servos"])
 if kind=="calibration":assert not set(m["fitRunIds"]) & set(m["holdoutRunIds"])
 if kind=="project":
  for k in ("robot","field","calibration"):
   with zipfile.ZipFile(io.BytesIO(z.read(m[k]["path"]))) as child:
    ch=json.loads(child.read("manifest.json"));assert (ch["id"],ch["revision"])==(m[k]["id"],m[k]["revision"])
  assert hashlib.sha256(z.read(m["source"]["path"])).hexdigest()==m["source"]["sha256"]
 return m
for ext,kind in types.items():
 f=root/"examples"/("demo."+ext)
 with zipfile.ZipFile(f) as z:m=check(z,kind)
 assert m==json.loads((root/"examples"/(kind+".json")).read_text(encoding='utf-8'))
 print("PASS",f.name)
print("5/5 synthetic package validations passed; application tests not run")
