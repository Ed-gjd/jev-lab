# JEV 公共调用封装：向本地 Kev 的 /v1/systemone 发 state + questions
import json, time, urllib.request

BASE = "http://127.0.0.1:8009/v1/systemone"

def call(state, questions, model="kev-latest", timeout=120):
    payload = {"model": model, "state": state, "questions": questions}
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(BASE, data=data, headers={"Content-Type": "application/json"})
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=timeout) as r:
        out = json.loads(r.read().decode("utf-8"))
    out["_wall_ms"] = round((time.time() - t0) * 1000, 1)
    return out

def noul(instruction):
    return {"type": "noul", "instructions": instruction}

def choice(instruction, criteria):
    # criteria: dict name -> description (description 可为 None)
    return {"type": "choice", "instructions": instruction, "criteria": criteria}

def score(instruction, criteria):
    return {"type": "score", "instructions": instruction, "criteria": criteria}
