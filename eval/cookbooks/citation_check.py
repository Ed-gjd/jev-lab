# 抄官方 cookbook: citation_check —— 用 Choice 判断引文是否支持论点 + confidence 路由
import json, sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from common import call, choice, noul

Q = {
    "verdict": choice(
        "Does the quoted passage support, contradict, or say nothing about the claim?",
        {
            "supported": "The passage states or directly implies the claim is true.",
            "contradicted": "The passage states or directly implies the claim is false.",
            "unsupported": "The passage does not say whether the claim is true or false.",
        },
    ),
    "quote_present": noul("Does the quote appear verbatim in the source passage?"),
}

CASES = [
    {"id":"k01","verdict_gold":"supported","source":"The Eiffel Tower is located in Paris, France. It was completed in 1889 for the World's Fair.","claim":"The Eiffel Tower was completed in 1889.","quote":"It was completed in 1889 for the World's Fair."},
    {"id":"k02","verdict_gold":"supported","source":"Jev is a System One model from TypeSafe that returns typed answers with calibrated probabilities without generating text.","claim":"Jev returns calibrated probabilities.","quote":"returns typed answers with calibrated probabilities without generating text"},
    {"id":"k03","verdict_gold":"supported","source":"Our study of 10,000 questions found OpenJev scored 84.0% accuracy, compared with 85.4% for the hosted Jev API.","claim":"OpenJev was slightly less accurate than the hosted Jev API on 10,000 questions.","quote":"OpenJev scored 84.0% accuracy, compared with 85.4% for the hosted Jev API."},
    {"id":"k04","verdict_gold":"contradicted","source":"The meeting was moved from Monday to Wednesday because of the holiday.","claim":"The meeting was moved to Monday.","quote":"The meeting was moved from Monday to Wednesday"},
    {"id":"k05","verdict_gold":"contradicted","source":"Prices rose by 3% in 2025 and then fell by 1% in 2026.","claim":"Prices fell in 2025.","quote":"Prices rose by 3% in 2025"},
    {"id":"k06","verdict_gold":"contradicted","source":"The contract requires 60 days notice before termination.","claim":"The contract allows termination with 7 days notice.","quote":"requires 60 days notice before termination"},
    {"id":"k07","verdict_gold":"unsupported","source":"The device weighs 250 grams and has a 6-inch screen.","claim":"The device has a waterproof case.","quote":"The device weighs 250 grams"},
    {"id":"k08","verdict_gold":"unsupported","source":"The study surveyed 500 users in Japan and found 70% satisfaction.","claim":"The product is popular in Europe.","quote":"The study surveyed 500 users in Japan"},
    {"id":"k09","verdict_gold":"fabricated_quote","source":"Jev was released by TypeSafe AI on September 15, 2026.","claim":"Jev was released in 2024.","quote":"Jev was first released in 2024 by OpenAI."},
    {"id":"k10","verdict_gold":"fabricated_quote","source":"The server supports Python 3.12 and 3.13.","claim":"The server requires Python 3.14.","quote":"Only Python 3.14 or newer is supported."},
]

def route(choice_p, verdict, conf, quote_present):
    if quote_present < 0.5: return "fabricated_quote"
    if conf < 0.45: return "needs_review"
    if verdict == "supported": return "verified"
    if verdict == "contradicted": return "contradicted"
    return "unsupported"

rows = []
for c in CASES:
    state = {"source": c["source"], "claim": c["claim"], "quote": c["quote"]}
    r = call(state, Q)
    a = r["answers"]
    v = a["verdict"]; qp_model = a["quote_present"]["noul"]
    # 精确子串校验放代码（官方原则：exact lookup 归 code，语义判断归 Jev）
    norm = lambda x: " ".join(x.lower().split())
    qp_code = 1.0 if norm(c["quote"]) in norm(c["source"]) else 0.0
    act = route(v["probabilities"], v["choice"], v["confidence"], qp_code)
    rows.append({"id": c["id"], "gold": c["verdict_gold"], "route": act, "choice": v["choice"], "confidence": v["confidence"], "probs": v["probabilities"], "quote_present_code": qp_code, "quote_present_model": qp_model, "raw": r})
    print(f"{c['id']} gold={c['verdict_gold']:16s} -> route={act:16s} | verdict={v['choice']}({v['probabilities'][v['choice']]:.2f}) conf={v['confidence']:.2f} quote_code={int(qp_code)} quote_model={qp_model:.2f} | {c['claim'][:44]}")

out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "out", "citations_out.jsonl")
with open(out, "w", encoding="utf-8") as f:
    for r in rows: f.write(json.dumps(r, ensure_ascii=False) + "\n")
print("saved", out)
