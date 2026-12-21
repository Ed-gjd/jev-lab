import json, sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from common import call

BASE = os.path.dirname(os.path.abspath(__file__))
questions = json.load(open(os.path.join(BASE, "questions.json"), encoding="utf-8"))
cases = [json.loads(l) for l in open(os.path.join(BASE, "cases.jsonl"), encoding="utf-8") if l.strip()]

def decide(a):
    n = {k: v["noul"] for k, v in a.items() if v["type"] == "noul"}
    if n.get("needs_human", 0) > 0.7 or n.get("is_angry", 0) > 0.7: return "human_escalate"
    if n.get("mentions_duplicate_charge", 0) > 0.7: return "billing_review"
    if n.get("is_refund_request", 0) > 0.7 and n.get("is_shipping_issue", 0) > 0.7: return "returns_team"
    if n.get("is_billing_issue", 0) > 0.7: return "billing_team"
    if n.get("is_shipping_issue", 0) > 0.7: return "shipping_team"
    if any(0.3 <= v <= 0.7 for v in n.values()): return "human_review"
    ch = a.get("issue_type", {})
    if ch.get("probabilities"):
        k = max(ch["probabilities"], key=lambda x: ch["probabilities"][x])
        if ch["probabilities"][k] > 0.5: return f"{k}_team"
    return "auto_reply"

out_path = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(BASE, "..", "out", "triage_out.jsonl")
os.makedirs(os.path.dirname(out_path), exist_ok=True)
rows = []
for c in cases:
    r = call(c["state"], questions)
    a = r["answers"]
    act = decide(a)
    n = {k: round(v["noul"], 3) for k, v in a.items() if v["type"] == "noul"}
    ch = a["issue_type"]; sc = a["urgency"]
    row = {"id": c["id"], "note": c["note"], "state": c["state"], "action": act, "nouls": n, "choice": ch["choice"], "choice_p": {k: round(v, 3) for k, v in ch["probabilities"].items()}, "urgency": round(sc["score"], 2), "latency_ms": r.get("latency_ms")}
    rows.append(row); rows[-1]["raw"] = r
    print(f"{c['id']} {act:16s} | refund={n['is_refund_request']:.2f} ship={n['is_shipping_issue']:.2f} bill={n['is_billing_issue']:.2f} dup={n['mentions_duplicate_charge']:.2f} angry={n['is_angry']:.2f} human={n['needs_human']:.2f} | choice={ch['choice']}({max(ch['probabilities'].values()):.2f}) urg={sc['score']:.2f} | {c['note']}")
with open(out_path, "w", encoding="utf-8") as f:
    for r in rows: f.write(json.dumps(r, ensure_ascii=False) + "\n")
print("saved", out_path)
