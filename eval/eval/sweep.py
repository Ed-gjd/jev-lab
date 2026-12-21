# 评测：150 条 tasksource validation (60 choice / 50 noul / 40 score)
# 指标：分组准确率、Brier、ECE、Noul 阈值扫描、选项顺序翻转率、重复一致性
import json, sys, os, random, math
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from common import call

PQ = os.environ.get("JEV_DATASET_PARQUET", "datasets/tasksource_validation.parquet")
OUT = "out/eval_main.json"
random.seed(42)

import pyarrow.parquet as pq
table = pq.read_table(PQ)
allrows = table.to_pylist()
by = {"choice": [], "noul": [], "score": []}
for r in allrows:
    if r["kind"] in by: by[r["kind"]].append(r)
random.shuffle(by["choice"]); random.shuffle(by["noul"]); random.shuffle(by["score"])
rows = by["choice"][:60] + by["noul"][:50] + by["score"][:40]
random.shuffle(rows)

def build(r, opts=None, reverse=False):
    ln = lambda x: (json.loads(x) if isinstance(x, str) else list(x)) if x is not None else []
    options = ln(r["options"]); target = ln(r["target"])
    options = [str(o) for o in options]; target = [float(t) for t in target]
    if opts is not None: options = opts
    k = r["kind"]
    if k == "choice":
        crit = {f"opt_{i}": o for i, o in enumerate(options)}
        q = {"q": {"type": "choice", "instructions": r["question"], "criteria": crit}}
    elif k == "noul":
        q = {"q": {"type": "noul", "instructions": r["question"]}}
    else:  # score
        crit = options if not reverse else list(reversed(options))
        q = {"q": {"type": "score", "instructions": r["question"], "criteria": crit}}
    return options, target, q

def extract(r, resp, options):
    k = r["kind"]; a = resp["answers"]["q"]
    if k == "choice":
        p = [a["probabilities"].get(f"opt_{i}", 0.0) for i in range(len(options))]
        return {"pred_idx": options.index(a["choice"]) if a["choice"] in options else int(a["choice"].split("_")[1]), "probs": p, "top_p": max(p), "choice_text": a["choice"]}
    if k == "noul":
        return {"p": a["noul"]}
    p = [a["probabilities"].get(str(i), 0.0) for i in range(len(options))]
    return {"probs": p, "score": a["score"], "top_p": max(p)}

def ece(pairs, bins=10):
    # pairs: list of (confidence, correct 0/1)
    n = len(pairs)
    if not n: return 0.0
    e = 0.0
    for b in range(bins):
        lo, hi = b / bins, (b + 1) / bins
        sel = [c for p, c in pairs if (p > lo and p <= hi) or (b == 0 and p == 0)]
        if sel:
            e += len(sel) / n * abs(sum(sel) / len(sel) - sum(p for p, c in pairs if (p > lo and p <= hi) or (b == 0 and p == 0)) / len(sel))
    return e

res = {"n": len(rows), "per_kind": {}, "rows": []}
corrects = {"choice": [], "noul": [], "score": []}
confs, briers = [], []
for idx, r in enumerate(rows):
    options, target, q = build(r)
    resp = call(r["state"], q)
    ex = extract(r, resp, options)
    k = r["kind"]; t = target
    if k == "choice":
        y = max(range(len(t)), key=lambda i: t[i])
        ok = int(ex["pred_idx"] == y)
        brier = sum((ex["probs"][i] - t[i]) ** 2 for i in range(len(t))) / len(t)
        conf = ex["top_p"]
    elif k == "noul":
        p = ex["p"]; truth = t[0]
        ok = int((p >= 0.5) == (truth >= 0.5))
        brier = (p - truth) ** 2
        conf = max(p, 1 - p)
    else:
        y = max(range(len(t)), key=lambda i: t[i])
        ok = int(max(range(len(ex["probs"])), key=lambda i: ex["probs"][i]) == y)
        brier = sum((ex["probs"][i] - t[i]) ** 2 for i in range(len(t))) / len(t)
        conf = ex["top_p"]
    corrects[k].append(ok); confs.append((conf, ok)); briers.append(brier)
    res["rows"].append({"id": r["id"], "kind": k, "source": r["source"], "ok": ok, "brier": round(brier, 4), "conf": round(conf, 4), "ex": {kk: (round(vv, 4) if isinstance(vv, float) else vv) for kk, vv in ex.items() if kk not in ("probs", "choice_text")}})
    if (idx + 1) % 30 == 0: print(f"  {idx+1}/{len(rows)} done", flush=True)

def acc(xs): return round(sum(xs) / len(xs), 4) if xs else None
for k in ["choice", "noul", "score"]:
    res["per_kind"][k] = {"n": len(corrects[k]), "acc": acc(corrects[k])}
res["overall_acc"] = acc([x for v in corrects.values() for x in v])
res["brier_mean"] = round(sum(briers) / len(briers), 4)
res["ece_10bin"] = round(ece(confs), 4)

# ---- Noul 阈值扫描 ----
noul_rows = [(row, r) for row, r in zip(res["rows"], rows) if row["kind"] == "noul"]
# 重算需要 p 和 truth
sweep = []
noul_data = []
for row, r in zip(res["rows"], rows):
    if row["kind"] != "noul": continue
# 用表格里的 ex p 不够，重跑一次保留 p
nd = []
for r in [x for x in rows if x["kind"] == "noul"][:50]:
    options, target, q = build(r)
    resp = call(r["state"], q); p = resp["answers"]["q"]["noul"]; truth = target[0]
    nd.append((p, truth))
for thr in [0.5, 0.6, 0.7, 0.8, 0.9, 0.95]:
    acc_sel = [(1 if p >= 0.5 else 0, 1 if t >= 0.5 else 0) for p, t in nd if p >= thr or p <= 1 - thr]
    cov = len(acc_sel) / len(nd)
    err = (sum(1 for a, b in acc_sel if a != b) / len(acc_sel)) if acc_sel else None
    sweep.append({"thr": thr, "coverage": round(cov, 3), "error_on_accepted": None if err is None else round(err, 3)})
res["noul_threshold_sweep"] = sweep

# ---- 选项顺序翻转率 (50 choice) ----
ch = [r for r in rows if r["kind"] == "choice"][:50]
flips = 0
for r in ch:
    options = [str(o) for o in (json.loads(r["options"]) if isinstance(r["options"], str) else list(r["options"]))]; t = [float(x) for x in (json.loads(r["target"]) if isinstance(r["target"], str) else list(r["target"]))]
    resp1 = call(r["state"], build(r)[2])
    a1 = resp1["answers"]["q"]["choice"]
    perm = list(range(len(options))); random.shuffle(perm)
    opts2 = [options[i] for i in perm]
    crit2 = {f"opt_{i}": o for i, o in enumerate(opts2)}
    resp2 = call(r["state"], {"q": {"type": "choice", "instructions": r["question"], "criteria": crit2}})
    a2 = resp2["answers"]["q"]["choice"]
    text1 = options[int(a1.split("_")[1])]; text2 = opts2[int(a2.split("_")[1])]
    flips += int(text1 != text2)
res["shuffle_flip_rate_choice_50"] = round(flips / len(ch), 3)

# ---- 重复一致性 (50 mixed) ----
mixed = rows[:50]
changed = 0
for r in mixed:
    q = build(r)[2]
    r1 = call(r["state"], q)["answers"]["q"]; r2 = call(r["state"], q)["answers"]["q"]
    if r["kind"] == "choice": diff = r1["choice"] != r2["choice"]
    elif r["kind"] == "noul": diff = abs(r1["noul"] - r2["noul"]) > 1e-6
    else: diff = abs(r1["score"] - r2["score"]) > 1e-6
    changed += int(diff)
res["repeat_flip_rate_50"] = round(changed / len(mixed), 3)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(res, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("SUMMARY", json.dumps({k: v for k, v in res.items() if k != "rows"}, ensure_ascii=False, indent=1))
print("saved", OUT)
