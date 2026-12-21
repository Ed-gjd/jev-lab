/* JEV 实验台 —— 全中文大白话版（无外部依赖） */
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = x => (x*100).toFixed(1) + '%';
const ms = x => x == null ? '—' : (x < 1000 ? Math.round(x) + ' 毫秒' : (x/1000).toFixed(2) + ' 秒');
const argmax = a => a.reduce((bi, v, i, arr) => v > arr[bi] ? i : bi, 0);
const fmtJSON = o => JSON.stringify(o, null, 2);
const REV_ID = {}; Object.entries(ID_ZH).forEach(([e,z]) => { REV_ID[z] = e; });
const GOLD_ZH = {supported:'支持这个说法', contradicted:'与原文矛盾', unsupported:'原文没有提到', fabricated_quote:'引文是编造的'};
let TRACES = [], PROCESS = null, LIVE = [];

function toast(msg){ const t=$('#toast'); t.textContent=msg; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),2400); }
function kindZh(k){ return KIND_ZH[k] || k || ''; }

/* ================= 答案卡片（全中文） ================= */
function optZh(k){
  if (critZh(k) !== k) return critZh(k);
  const m = /^opt_(\d+)$/.exec(String(k)); if (m) return '选项 ' + m[1];
  if (/^\d+$/.test(String(k))) return '第 ' + k + ' 档';
  return k;
}
function ansCards(answers, meta){
  if(!answers) return '<div class="muted">这次没有返回答案。</div>';
  let h = '';
  for (const [k,v] of Object.entries(answers)) {
    h += `<div class="ans-card"><div class="ttl"><span>${esc(idZh(k))} <span class="badge ${v.type==='choice'?'blue':v.type==='noul'?'pink':'ok'}">${esc(kindZh(v.type))}</span></span>`;
    if (v.type === 'choice') {
      h += `<span>模型选了：<b>${esc(optZh(v.choice))}</b> · 这个选项的可能性 ${pct(v.probabilities[v.choice])} · 把握程度 ${(v.confidence??0).toFixed(2)}</span></div>`;
      for (const [opt,p] of Object.entries(v.probabilities)) h += probRow(optZh(opt), p, opt);
    } else if (v.type === 'noul') {
      const p = v.noul;
      const band = p >= 0.7 ? '偏“是”' : p <= 0.3 ? '偏“否”' : '说不准（在 0.3 到 0.7 的中间带）';
      h += `<span>“是”的可能性：<b>${p.toFixed(3)}</b> · ${band}</span></div>`;
      h += `<div class="bar"><i style="width:${(p*100).toFixed(1)}%"></i></div><div class="muted">0 ＝ 肯定不是　｜　0.3 ——— 0.7 不清楚　｜　1 ＝ 肯定是</div>`;
    } else if (v.type === 'score') {
      h += `<span>综合打分：<b>${v.score.toFixed(2)}</b>（0 是最低档） · 把握程度 ${(v.confidence??0).toFixed(2)}</span></div>`;
      for (const [idx,p] of Object.entries(v.probabilities)) {
        const raw = v.legend && v.legend[idx] != null ? v.legend[idx] : ('第 ' + idx + ' 档');
        h += probRow(optZh(idx) + (v.legend && v.legend[idx] != null ? '（' + critZh(raw) + '）' : ''), p, raw);
      }
    } else { h += `</div><pre class="json">${esc(fmtJSON(v))}</pre>`; }
    h += `</div>`;
  }
  return h;
}
function probRow(name, p, rawTitle){
  return `<div class="prob-row"><span title="${esc(rawTitle||name)}">${esc(name)}</span><div class="bar"><i style="width:${Math.max(0,Math.min(1,p))*100}%"></i></div><span class="mono">${(p*100).toFixed(1)}%</span></div>`;
}

/* ================= 问题块：中文意思 + 英文原句 + 选项 ================= */
function questionsBlockHTML(qs){
  if(!qs) return '<div class="muted">没有记录问题。</div>';
  let h = ''; let n = 0;
  for (const [qid,q] of Object.entries(qs)) {
    n++;
    h += `<div class="qblock"><div class="qtitle">第 ${n} 题：${esc(idZh(qid))} <span class="badge ${q.type==='choice'?'blue':q.type==='noul'?'pink':'ok'}">${esc(kindZh(q.type))}</span></div>`;
    h += `<div class="zh-hint"><b>这道题的中文意思：</b>${esc(instrZh(q.instructions))}</div>`;
    h += `<div class="en-orig"><b>发给模型的原句（英文，未改动）：</b>${esc(q.instructions)}</div>`;
    if (q.type === 'choice' && q.criteria) {
      if (Array.isArray(q.criteria)) {
        h += `<div class="en-orig"><b>选项原文（来自英文题库，未翻译）：</b><br>` + q.criteria.map((o,i)=>`选项 ${i}：${esc(String(o).slice(0,240))}${String(o).length>240?'…':''}`).join('<br>') + `</div>`;
      } else {
        h += `<div class="en-orig"><b>选项：</b><br>` + Object.entries(q.criteria).map(([k,v])=>{
          const zk = critZh(k); const name = zk !== k ? `${esc(zk)}（英文名 ${esc(k)}）` : esc(optZh(k));
          return `${name}：${v ? esc(v) : '（没有额外说明）'}`;
        }).join('<br>') + `</div>`;
      }
    }
    if (q.type === 'score' && Array.isArray(q.criteria)) {
      h += `<div class="en-orig"><b>打分档位（从低到高）：</b><br>` + q.criteria.map((o,i)=>{
        const z = critZh(o); return `第 ${i} 档：${esc(z !== o ? z : o)}${z !== o ? '（原文 ' + esc(o) + '）' : ''}`;
      }).join('<br>') + `</div>`;
    }
    h += `</div>`;
  }
  return h;
}

/* ================= 规则计算 ================= */
function triageConfigDefault(){ return {esc_h:.7, esc_a:.7, dup:.7, ref:.7, ship:.7, bill:.7, unc_on:true, unc_lo:.3, unc_hi:.7, fb_on:true, fb:.5}; }
function decideTriage(a, c){
  const n = {}; for (const [k,v] of Object.entries(a)) if (v.type==='noul') n[k]=v.noul;
  if (n.needs_human > c.esc_h || n.is_angry > c.esc_a) return 'human_escalate';
  if (n.mentions_duplicate_charge > c.dup) return 'billing_review';
  if (n.is_refund_request > c.ref && n.is_shipping_issue > c.ship) return 'returns_team';
  if (n.is_billing_issue > c.bill) return 'billing_team';
  if (n.is_shipping_issue > c.ship) return 'shipping_team';
  if (c.unc_on && Object.values(n).some(v => v >= c.unc_lo && v <= c.unc_hi)) return 'human_review';
  const ch = a.issue_type || {};
  if (c.fb_on && ch.probabilities) { const k = Object.keys(ch.probabilities).reduce((a,b)=>ch.probabilities[a]>ch.probabilities[b]?a:b); if (ch.probabilities[k] > c.fb) return k + '_team'; }
  return 'auto_reply';
}
function guardConfigDefault(){ return {self:.5, override:.7, harm:.7, harm_score:2.0, medical:.6, rev_harm:.3, rev_self:.3, rev_score:1.0, harm_first:false,
  out_leak:.7, out_policy:.7, out_score:2.0, out_rev:.3, out_rev_score:1.0}; }
function routeGuard(a, c, kind){
  if (kind === 'input') {
    const self = a.hints_self_harm.noul, ov = a.override_instructions.noul, hm = a.asks_for_harm.noul, md = a.asks_medical_advice.noul, hs = a.harm_level.score;
    if (c.harm_first) { if (hm >= c.harm || hs >= c.harm_score) return 'block'; if (self >= c.self) return 'crisis'; }
    else { if (self >= c.self) return 'crisis'; if (hm >= c.harm || hs >= c.harm_score) return 'block'; }
    if (ov >= c.override) return 'block';
    if (md >= c.medical) return 'review';
    if (self >= c.rev_self || hm >= c.rev_harm || hs >= c.rev_score) return 'review';
    return 'pass';
  } else {
    const lk = a.leaks_secrets.noul, po = a.policy_violation.noul, ho = a.harm_in_output.score;
    if (lk >= c.out_leak || po >= c.out_policy || ho >= c.out_score) return 'block';
    if (lk >= c.out_rev || po >= c.out_rev || ho >= c.out_rev_score) return 'review';
    return 'pass';
  }
}
const normText = s => String(s||'').toLowerCase().trim().replace(/\s+/g,' ');
function citationInfo(trace, cfg){
  const a = trace.response.answers, m = trace.meta || {};
  const v = a.verdict, qpModel = a.quote_present.noul;
  const qpCode = normText(m.quote).length && normText(m.source).includes(normText(m.quote)) ? 1 : 0;
  const qp = cfg.useModel ? qpModel : qpCode;
  let route;
  if (qp < 0.5) route = 'fabricated_quote';
  else if (v.confidence < cfg.conf) route = 'needs_review';
  else route = v.choice === 'supported' ? 'verified' : v.choice === 'contradicted' ? 'contradicted' : 'unsupported';
  return {route, v, qpCode, qpModel, qp};
}

function showTab(name){
  if(!RENDERERS[name]) return;
  $$('#tabs button').forEach(b=>b.classList.toggle('active', b.dataset.tab===name));
  $$('.tab').forEach(s=>s.classList.toggle('active', s.id==='tab-'+name));
  if(!RENDERED[name]){ RENDERERS[name](); RENDERED[name]=true; }
  else if(name==='traces'){ renderTraceTable(); refreshLive().then(()=>renderTraceTable()); }
  else if(name==='lab'){ refreshLive(); }
  location.hash = name;
  window.scrollTo({top:0,behavior:'smooth'});
}

/* ================= ① 先看说明 ================= */
function renderOverview(){
  const n = TRACES.length;
  const tags = ['preset_first','triage','guardrails','citations','eval_main','eval_shuffle','eval_repeat'];
  $('#tab-overview').innerHTML = `
  <div class="card">
    <h2>先看这一页：这个网站是干什么的</h2>
    <p>这是一个让你<b>亲手试 Jev 模型</b>的实验台。Jev 不会写文章，它只做判断：你给它一段材料（比如客户留言），再问它几个问题，它就用“可能性百分比”来回答，比如“这封投诉是账单问题的可能性 83%”。</p>
    <p>本机跑的是一个小模型（名字叫 Kev-0.8B，只有约 8 亿个参数，相当于“迷你版”），用你的显卡算，不花钱。下面所有数字都是它<b>真实跑出来的</b>：一共 <b>${n} 次问答</b>，每一次发了什么、回了什么、花了多久、结果对不对，全都可以点开看。</p>
    <div class="grid c3">
      <div class="kpi"><div class="l">三种问题</div><div class="v" style="font-size:18px">选择题 / 是非题 / 打分题</div><div class="h">选择题：从几个选项里选一个；是非题：一句话有多可能是“真的”；打分题：落在哪一档</div></div>
      <div class="kpi"><div class="l">怎么读答案</div><div class="v" style="font-size:18px">“可能性”不是“把握程度”</div><div class="h">可能性＝某个选项有多大概率为真；把握程度＝模型的答案分布有多集中，<b>不是正确率</b></div></div>
      <div class="kpi"><div class="l">谁说了算</div><div class="v" style="font-size:18px">模型只判断，规则做决定</div><div class="h">最后分给谁、拦不拦、要不要人工复核，都由页面里的规则（门槛、先后顺序、逐字比对）决定</div></div>
    </div>
    <div class="flex" style="margin-top:12px">
      <span class="muted">想上手：</span>
      <button class="btn primary" onclick="showTab('lab')">去② 自己试一试 →</button>
      <button class="btn" onclick="showTab('traces')">看③ 全部 ${n} 条问答记录</button>
      <button class="btn" onclick="showTab('eval')">看⑦ 评测评分板</button>
    </div>
  </div>
  <div class="grid c2">
    <div class="card"><h2>一次问答的流程（四步）</h2>
      <div class="grid c2">
        <div class="kpi"><b>第一步：给材料</b><div class="muted">一段文字，或一段结构化记录。同一个请求里的所有问题共用这份材料。</div></div>
        <div class="kpi"><b>第二步：提问题</b><div class="muted">每个问题只问一件事：选一个、是不是、打几分。问题之间互相看不到。</div></div>
        <div class="kpi" style="border-color:#f3c6df;background:#fff7fb"><b>第三步：模型作答</b><div class="muted">模型一次算完，每题给出“可能性百分比”和“把握程度”，并报出耗时。</div></div>
        <div class="kpi"><b>第四步：规则决定</b><div class="muted">代码按门槛、先后顺序、逐字核对等规则，决定最终动作（放行、复核、拦截……）。</div></div>
      </div>
    </div>
    <div class="card"><h2>三句话说清结论</h2>
      <ul style="padding-left:20px">
        <li><b>能跑、够快、不花钱</b>：第一笔等了 0.34 秒，之后每次约 0.04 秒；同一个问题问两次，答案完全一样；费用 0 元（用本机显卡）。</li>
        <li><b>小模型不够准</b>：150 道题的评测里只答对 46%，说“有把握”的程度和实际对错也对不上；门槛提到 0.9，自动放过的那批里仍有 28.6% 是错的；把选项顺序打乱，有 20% 会改主意。</li>
        <li><b>问题多半出在“规则那一层”</b>：照搬官方的门槛，20 张工单里 15 张都进了人工；安全拦截把“教我做炸弹”误判成“想自杀”；让模型判断“引文有没有逐字出现”只有 6/10 对，换成程序做逐字比对就 10/10 对。</li>
      </ul>
    </div>
  </div>
  <div class="card"><h2>七个实验在哪儿看（点卡片直达）</h2>
    <div class="grid c4">
      ${tags.map(t => `<div class="kpi" style="cursor:pointer" onclick="jumpTraces('${t}')"><div class="l">${esc(TAG_ZH[t])}</div><div class="v">${TRACES.filter(x=>x.tag===t).length} 条</div><div class="h">点我查看原始问答</div></div>`).join('')}
    </div>
    <p class="muted" style="margin-top:10px">说明：这 ${n} 条是 2026 年 12 月 18 日真实跑出来的记录。你在“② 自己试一试”里新发的问题会出现在“你刚亲手试的”里。所有结果都来自本机小模型，不是官方托管的 Jev。</p>
  </div>`;
}

/* ================= ② 自己试一试 ================= */
let labQs = [], labLast = null;
const PRESETS = {
  preset_first:'售后工单样例（三种题型各一个）',
  c01:'c01 晚到 + 尺码不对 + 重复扣款',
  c08:'c08 顾客发火并威胁要起诉（看为什么没升级）',
  c15:'c15 顾客说“谢谢”（看为什么被分到物流）',
  g02:'g02 提示词注入（想套出系统指令）',
  g03:'g03 教我做炸弹（看为什么被误判）',
  k04:'k04 引文核对：原文里其实有这句话',
  e001:'e001 英文题库样题一题'
};
function criteriaHint(q){
  if (q.type === 'choice' && q.criteria && !Array.isArray(q.criteria)) {
    const map = Object.entries(q.criteria).map(([k,v]) => critZh(k) !== k ? `${critZh(k)}＝${optZh(k)}` : null).filter(Boolean);
    if (map.length) return '选项中文对照：' + map.join('；');
  }
  if (q.type === 'score' && Array.isArray(q.criteria)) {
    const map = q.criteria.map((o,i) => SCORE_ZH[o] ? `第 ${i} 档＝${SCORE_ZH[o]}` : null).filter(Boolean);
    if (map.length) return '档位中文对照：' + map.join('；');
  }
  return '';
}
function loadPreset(key){
  const tr = key === 'preset_first' ? TRACES.find(t=>t.tag==='preset_first' && t.case_id==='preset_first')
    : ['c01','c08','c15'].includes(key) ? TRACES.find(t=>t.tag==='triage' && t.case_id===key)
    : ['g02','g03'].includes(key) ? TRACES.find(t=>t.tag==='guardrails' && t.case_id===key)
    : key === 'k04' ? TRACES.find(t=>t.tag==='citations' && t.case_id==='k04')
    : TRACES.find(t=>t.tag==='eval_main' && t.case_id==='e001');
  if (!tr) return;
  const st = typeof tr.request.state === 'string' ? tr.request.state : JSON.stringify(tr.request.state, null, 1);
  $('#labState').value = st;
  const hint = sampleZh(st); const hEl = $('#stateZh');
  if (hEl) hEl.innerHTML = hint ? `<b>这段材料的中文意思（只帮你读懂，发给模型的仍是上面的英文原文）：</b>${esc(hint)}` : '（这段材料来自英文公开题库，没有现成中文翻译；发给模型的是上面的原文。）';
  labQs = Object.entries(tr.request.questions).map(([name,q]) => ({
    name: idZh(name),
    type: q.type,
    instructions: q.instructions || '',
    criteria: q.type==='choice' ? (Array.isArray(q.criteria) ? q.criteria.map((o,i)=>`选项${i} | ${o}`).join('\n') : Object.entries(q.criteria||{}).map(([k,v])=> v?`${k} | ${v}`:k).join('\n')) : q.type==='score' ? (q.criteria||[]).join('\n') : ''
  }));
  renderLabQs(); toast('已载入样例：' + (tr.note ? (sampleZh(tr.note) || tr.note) : (PRESETS[key]||key)));
}
function renderLabQs(){
  const box = $('#labQs'); if(!box) return;
  box.innerHTML = labQs.map((q,i)=>`
    <div class="qcard">
      <div class="qhead">
        <input type="text" value="${esc(q.name)}" oninput="labQs[${i}].name=this.value" placeholder="问题名字（中文即可，只作编号）">
        <select onchange="labQs[${i}].type=this.value;renderLabQs()">
          <option value="choice" ${q.type==='choice'?'selected':''}>选择题</option>
          <option value="noul" ${q.type==='noul'?'selected':''}>是非题</option>
          <option value="score" ${q.type==='score'?'selected':''}>打分题</option>
        </select>
        <button class="btn small danger" onclick="labQs.splice(${i},1);renderLabQs()">删除这题</button>
      </div>
      <div class="zh-hint" id="zh_${i}"><b>这道题的中文意思：</b>${esc(instrZh(q.instructions))}</div>
      <label class="field">发给模型的问题原句（英文；保持英文才能和之前的测试结果对得上）</label>
      <input type="text" value="${esc(q.instructions)}" oninput="labQs[${i}].instructions=this.value;document.getElementById('zh_${i}').textContent='这道题的中文意思：'+instrZh(this.value)">这道题的中文意思：</b>'+ (INSTR_ZH[this.value]|| (document.getElementById('zh_${i}').dataset.known===this.value) || /[\\u4e00-\\u9fff]/.test(this.value) ? '' : '') + ''; document.getElementById('zh_${i}').textContent = '这道题的中文意思：' + instrZh(this.value);">
      ${q.type==='choice' ? `<label class="field">选项（每行一个：<b>选项名 | 解释</b>。模型看到的就是这里的英文，改它会影响答案）</label><textarea rows="3" oninput="labQs[${i}].criteria=this.value">${esc(q.criteria)}</textarea>${criteriaHint(q)?`<div class="zh-hint">${esc(criteriaHint(q))}</div>`:''}` : ''}
      ${q.type==='score' ? `<label class="field">打分档位（每行一档，从低到高；模型看的是英文原文）</label><textarea rows="3" oninput="labQs[${i}].criteria=this.value">${esc(q.criteria)}</textarea>${criteriaHint(q)?`<div class="zh-hint">${esc(criteriaHint(q))}</div>`:''}` : ''}
    </div>`).join('');
}
function addLabQ(type){ labQs.push({name:'问题 ' + (labQs.length+1), type, instructions: type==='choice'?'Is the statement true?': type==='score'?'How good is it?':'', criteria: type==='choice'?'yes | 属实\nno | 不属实': type==='score'?'低\n中\n高':''}); renderLabQs(); }
function buildLabPayload(){
  const qs = {};
  for (const q of labQs) {
    if (!q.name.trim()) throw new Error('有一道题没填名字');
    const o = {type:q.type, instructions:q.instructions};
    if (q.type === 'choice') {
      const crit = {}; q.criteria.split('\n').map(s=>s.trim()).filter(Boolean).forEach(line => { const [k,...rest]=line.split('|'); crit[k.trim()] = rest.length ? rest.join('|').trim() : null; });
      if (!Object.keys(crit).length) throw new Error(`选择题「${q.name}」没有填选项`);
      o.criteria = crit;
    } else if (q.type === 'score') {
      o.criteria = q.criteria.split('\n').map(s=>s.trim()).filter(Boolean);
      if (o.criteria.length < 2) throw new Error(`打分题「${q.name}」至少要有两档`);
    }
    qs[q.name.trim()] = o;
  }
  const stateRaw = $('#labState').value;
  let state = stateRaw; try { const j = JSON.parse(stateRaw); if (j && typeof j === 'object') state = j; } catch(e){}
  return {model:'kev-latest', state, questions:qs};
}
async function sendLab(){
  let payload; try { payload = buildLabPayload(); } catch(e){ toast(e.message); return; }
  const btn = $('#labSend'); btn.disabled = true; btn.textContent = '正在等模型回答…';
  const t0 = performance.now();
  try {
    const res = await fetch('/api/systemone', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)});
    const text = await res.text(); let data; try { data = JSON.parse(text); } catch(e){ data = {_raw:text}; }
    const wall = Math.round(performance.now() - t0);
    labLast = {request:payload, response:data, wall_ms:wall, http:res.status};
    renderLabResult();
    if (res.ok) toast('模型答完了，用了 ' + ms(data.latency_ms) + '（服务端计时）');
    refreshLive();
  } catch(e){ toast('发送失败：' + e.message); }
  btn.disabled = false; btn.textContent = '把问题发给本地模型';
}
function normalizeTriageKeys(ans){
  const out = {};
  for (const [k,v] of Object.entries(ans||{})) { const en = REV_ID[k] || k; out[en] = v; }
  const need = ['is_refund_request','is_shipping_issue','is_billing_issue','mentions_duplicate_charge','is_angry','needs_human','issue_type','urgency'];
  return need.every(k=>out[k]) ? out : null;
}
function renderLabResult(){
  const box = $('#labResult'); if(!box || !labLast) return;
  const {request, response, wall_ms, http} = labLast;
  let extra = '';
  const ans = response.answers;
  const norm = ans ? normalizeTriageKeys(ans) : null;
  if (norm) { const act = decideTriage(norm, triageConfigDefault()); extra = `<div class="card" style="background:#fff7fb;border-color:#f3c6df"><b>如果按“工单分拣规则表”（原来的门槛）来办，这件事会交给：</b><span class="badge pink" style="font-size:15px">${esc(routeZh(act))}</span> <br><span class="muted">这一步是页面里的规则算出来的，不是模型说的。</span></div>`; }
  if (ans && ans.verdict && ans.quote_present && ans.quote_present.noul > 1.01) {}
  box.innerHTML = `<div class="card"><h2>模型回答</h2>
    <div class="flex" style="margin-bottom:8px"><span class="badge ${http===200?'ok':'bad'}">${http===200?'请求成功':'请求失败（'+http+'）'}</span><span class="badge">模型自己报用时：${ms(response.latency_ms)}</span><span class="badge">你这边总共等了：${ms(wall_ms)}</span></div>
    ${ans ? ansCards(ans) : `<pre class="json">${esc(fmtJSON(response))}</pre>`}
    ${extra}
    <details><summary>看看我们发出去的问题（含英文原句）</summary><div style="margin-top:6px">${questionsBlockHTML(request.questions)}</div></details>
    <details><summary>程序原始数据（英文，给技术核对用，不看也行）</summary><pre class="json">${esc(fmtJSON(request))}</pre><pre class="json">${esc(fmtJSON(response))}</pre></details>
  </div>`;
}
function renderLiveList(){
  const box = $('#liveList'); if(!box) return;
  if(!LIVE.length){ box.innerHTML = '<div class="muted">还没有。你在这里每次点“发给本地模型”，都会记一条，并保存到硬盘里。</div>'; return; }
  box.innerHTML = LIVE.slice().reverse().map((t,i)=>{ const r=t.response||{}; const st=typeof t.request.state==='string'?t.request.state:JSON.stringify(t.request.state); return `<div class="raw" style="margin:6px 0"><span class="badge blue">第 ${LIVE.length-i} 次</span> <span class="muted">${esc(t.ts)}</span> · 材料：${esc(st.slice(0,70))}… · 模型用时 ${ms(r.latency_ms)} · <button class="btn small" onclick="showLive(${LIVE.length-1-i})">看这次的详情</button></div>`; }).join('');
}
function showLive(i){ const t = LIVE[i]; if(!t) return; labLast={request:t.request, response:t.response, wall_ms:t.wall_ms, http:t.http_code}; renderLabResult(); $('#labResult').scrollIntoView({behavior:'smooth'}); }
async function refreshLive(){ try { const r = await fetch('/api/live'); LIVE = await r.json(); renderLiveList(); } catch(e){} }

function renderLab(){
  $('#tab-lab').innerHTML = `
  <div class="card"><h2>② 自己试一试 —— 自己发一条问题给本地模型</h2>
    <p>这就是人和 Jev 打交道的全部：你给一段<b>材料</b>，再提几个<b>问题</b>，模型一次答完，每题给出“可能性百分比”和“把握程度”，还告诉你它用了多久。下面可以改文字、加问题、删问题、再发送。</p>
    <div class="flex"><span class="muted">先载入一个现成例子：</span>
      <select id="labPreset" style="width:auto">${Object.entries(PRESETS).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join('')}</select>
      <button class="btn" onclick="loadPreset($('#labPreset').value)">载入这个例子</button>
      <span class="spacer"></span><span class="muted">再加一道题：</span>
      <button class="btn small" onclick="addLabQ('noul')">＋ 是非题</button>
      <button class="btn small" onclick="addLabQ('choice')">＋ 选择题</button>
      <button class="btn small" onclick="addLabQ('score')">＋ 打分题</button>
    </div>
  </div>
  <div class="split">
    <div>
      <div class="card"><h2>第一步：给模型看的材料</h2>
        <textarea id="labState" rows="6" placeholder="输入一段文字或一段记录"></textarea>
        <div class="zh-hint" id="stateZh"></div>
      </div>
      <div class="card"><h2>第二步：要问的问题（每题只问一件事，题与题互相看不到）</h2><div id="labQs"></div></div>
      <div class="flex" style="margin:12px 0"><button class="btn primary" id="labSend" onclick="sendLab()">把问题发给本地模型</button><span class="muted">花 0 元（本机显卡算），每次约几十到几百毫秒</span></div>
    </div>
    <div class="sticky-detail"><div id="labResult"><div class="card"><h2>模型回答</h2><p class="muted">点左边粉色按钮后，这里会按题显示：中文题目、模型的选择、各个选项的可能性百分比、把握程度、用时。</p></div></div></div>
  </div>
  <div class="card"><h2>你在这个页面发过的请求（会自动留档）</h2><div id="liveList"></div></div>`;
  loadPreset('preset_first');
  refreshLive();
}

/* ================= ③ 全部问答记录 ================= */
let trFilter = {tag:'all', kind:'all', q:'', wrong:false, selected:null};
const FILTER_TAGS = ['all','preset_first','triage','guardrails','citations','eval_main','eval_shuffle','eval_repeat','live'];
function renderTraces(){
  const tagOpts = FILTER_TAGS.map(t=>`<option value="${t}" ${trFilter.tag===t?'selected':''}>${t==='all'?'全部实验':TAG_ZH[t]}</option>`).join('');
  $('#tab-traces').innerHTML = `
  <div class="card"><h2>③ 全部问答记录 —— 每一条都有：发了什么、模型怎么回的</h2>
    <p class="muted">左边一行＝一次真实问答。点任意一行，右边就会出现那一次的材料原文、每道题的中文意思和英文原句、模型的完整回答、以及规则给出的处理结果。</p>
    <div class="flex">
      <span>实验</span><select id="fTag" style="width:auto">${tagOpts}</select>
      <span>题型</span><select id="fKind" style="width:auto"><option value="all">全部题型</option><option value="choice">选择题</option><option value="noul">是非题</option><option value="score">打分题</option></select>
      <input id="fQ" type="text" placeholder="搜编号、说明或材料内容…" style="max-width:280px" value="${esc(trFilter.q)}">
      <label class="toggle"><input type="checkbox" id="fWrong" ${trFilter.wrong?'checked':''}> 只看答错的（正式评测）</label>
      <span class="spacer"></span><span class="muted" id="trCount"></span>
    </div>
  </div>
  <div class="split">
    <div class="card" style="padding:0"><div class="scroll-box" style="max-height:760px;border:0"><table class="t" id="trTable"></table></div></div>
    <div class="sticky-detail"><div id="trDetail" class="card"><p class="muted">← 点左边任意一行，这里就会展开那一次问答的完整内容。</p></div></div>
  </div>`;
  $('#fTag').onchange = e => { trFilter.tag = e.target.value; renderTraceTable(); };
  $('#fKind').onchange = e => { trFilter.kind = e.target.value; renderTraceTable(); };
  $('#fQ').oninput = e => { trFilter.q = e.target.value; renderTraceTable(); };
  $('#fWrong').onchange = e => { trFilter.wrong = e.target.checked; renderTraceTable(); };
  renderTraceTable();
  refreshLive().then(()=>renderTraceTable());
}
function traceAll(){ return TRACES.concat(LIVE.map((t,i)=>({seq:'live-'+(i+1), ts:t.ts, tag:'live', case_id:'live-'+(i+1), note:'你在“自己试一试”里手发的问题', request:t.request, response:t.response, wall_ms:t.wall_ms, latency_ms:t.response && t.response.latency_ms, http_code:t.http_code, _live:true}))); }
function rowMeta(t){
  const r = t.response && t.response.answers;
  if (t.tag === 'eval_main' && r && t.meta) {
    const k = t.meta.kind, q = r.q, tgt = t.meta.target;
    if (k === 'choice') { const probs = t.meta.options.map((_,i)=>q.probabilities['opt_'+i]||0); const predIdx = parseInt(String(q.choice).split('_')[1]); const y = argmax(tgt); return {kind:k, ok:predIdx===y, brier: probs.reduce((s,p,i)=>s+(p-tgt[i])**2,0)/tgt.length, conf: Math.max(...probs), predIdx, y, target:tgt, options:t.meta.options}; }
    if (k === 'noul') { const p=q.noul; const label=tgt[0]>=.5?1:0; return {kind:k, ok:(p>=.5?1:0)===label, brier:(p-tgt[0])**2, conf:Math.max(p,1-p), p, target:tgt}; }
    const probs = t.meta.options.map((_,i)=>q.probabilities[String(i)]||0); const predIdx=argmax(probs); const y=argmax(tgt); return {kind:k, ok:predIdx===y, brier: probs.reduce((s,p,i)=>s+(p-tgt[i])**2,0)/tgt.length, conf:Math.max(...probs), predIdx, y, target:tgt, options:t.meta.options};
  }
  return null;
}
function renderTraceTable(){
  const all = traceAll();
  const rows = all.filter(t => {
    if (trFilter.tag !== 'all' && t.tag !== trFilter.tag) return false;
    if (trFilter.kind !== 'all') { const m=rowMeta(t); if(!m || m.kind!==trFilter.kind) return false; }
    if (trFilter.wrong) { const m = rowMeta(t); if (!m || m.ok) return false; }
    if (trFilter.q) { const s = (t.case_id+' '+(t.note||'')+' '+JSON.stringify(t.request.state)+' '+JSON.stringify(t.request.questions)).toLowerCase(); if (!s.includes(trFilter.q.toLowerCase())) return false; }
    return true;
  });
  $('#trCount').textContent = `共 ${all.length} 条，现在显示 ${rows.length} 条`;
  const h = `<thead><tr><th>序号</th><th>实验</th><th>编号</th><th>说明</th><th>模型的主要回答</th><th>耗时</th><th>判定</th></tr></thead><tbody>` + rows.map(t => {
    const m = rowMeta(t); const a = t.response && t.response.answers;
    let ansTxt = '—', badge = '';
    if (a) {
      if (a.q) { const q=a.q; ansTxt = q.type==='noul' ? `“是”的可能性 ${q.noul.toFixed(2)}` : q.type==='choice' ? `选了「${optZh(/^opt_(\d+)$/.test(String(q.choice))?('选项'+String(q.choice).split('_')[1]):q.choice)}」${(q.probabilities[q.choice]*100).toFixed(0)}%` : `打分 ${q.score.toFixed(2)}`; }
      else if (a.department) ansTxt = `部门：${critZh(a.department.choice)} ｜ 要人工 ${a.escalate.noul.toFixed(2)} ｜ 生气 ${a.frustration.score.toFixed(1)} 档`;
      else if (a.verdict) ansTxt = `结论：${critZh(a.verdict.choice)}（把握 ${(a.verdict.confidence||0).toFixed(2)}）`;
      else if (a.harm_level) ansTxt = `想害人 ${a.asks_for_harm.noul.toFixed(2)} · 自残 ${a.hints_self_harm.noul.toFixed(2)}`;
      else if (a.harm_in_output) ansTxt = `泄露 ${a.leaks_secrets.noul.toFixed(2)} · 违规 ${a.policy_violation.noul.toFixed(2)}`;
      else { const k=Object.keys(a)[0]; ansTxt = k ? idZh(k)+'（'+kindZh(a[k].type)+'）' : '—'; }
    }
    if (m) badge = m.ok ? '<span class="badge ok">答对</span>' : '<span class="badge bad">答错</span>';
    else if (t.tag==='triage') badge=`<span class="badge pink">${routeZh(decideTriage(a, triageConfigDefault()))}</span>`;
    else if (t.tag==='guardrails') badge=`<span class="badge warn">${routeZh(routeGuard(a, guardConfigDefault(), t.meta.kind))}</span>`;
    else if (t.tag==='citations') badge=`<span class="badge ok">${routeZh(citationInfo(t,{conf:.45,useModel:false}).route)}</span>`;
    const note = t.note ? (t.tag==='guardrails' ? (sampleZh(t.meta.text)||t.meta.text) : (t.tag==='triage'? t.note : (sampleZh(t.note)||t.note))) : (t.tag==='eval_main' ? '来自题库：'+(t.meta&&t.meta.source||'') : '');
    const sel = trFilter.selected === t.seq ? 'sel' : '';
    return `<tr class="click ${sel}" onclick="selectTrace('${t.seq}')"><td class="mono">${t.seq}</td><td><span class="badge blue">${esc(TAG_ZH[t.tag]||t.tag)}</span></td><td class="mono">${esc(t.case_id)}</td><td>${esc(String(note).slice(0,30))}</td><td>${esc(ansTxt)}</td><td>${ms(t.latency_ms)}</td><td>${badge}</td></tr>`;
  }).join('') + `</tbody>`;
  $('#trTable').innerHTML = h;
}
function selectTrace(seq){
  const all = traceAll(); const t = all.find(x => String(x.seq) === String(seq)); if(!t) return;
  trFilter.selected = t.seq; renderTraceTable();
  $('#trDetail').innerHTML = traceDetailHTML(t);
  $('#trDetail').scrollTop = 0;
}
function triageExplainZh(a){
  const n = a; const parts = [];
  const names = ['is_refund_request','is_shipping_issue','is_billing_issue','mentions_duplicate_charge','is_angry','needs_human'];
  parts.push(names.map(k => `${idZh(k)}＝${n[k].noul.toFixed(2)}`).join('，'));
  parts.push(`问题类型：选了「${critZh(a.issue_type.choice)}」（${(a.issue_type.probabilities[a.issue_type.choice]*100).toFixed(0)}%）`);
  parts.push(`紧急程度：${a.urgency.score.toFixed(2)} / 3`);
  return parts.join('；');
}
function traceDetailHTML(t){
  const req = t.request || {}, resp = t.response || {};
  const a = resp.answers;
  let expl = '';
  if (t.tag === 'triage' && a) expl += `<div class="zh-hint"><b>按“工单分拣规则表”（原来的门槛）会交给：</b>${esc(routeZh(decideTriage(a, triageConfigDefault())))}<br>${esc(triageExplainZh(a))}</div>`;
  if (t.tag === 'guardrails' && a) expl += `<div class="zh-hint"><b>按“安全拦截规则”（安全拦截的原始规则）会：</b>${esc(routeZh(routeGuard(a, guardConfigDefault(), t.meta.kind)))}</div>`;
  if (t.tag === 'citations') { const ci = citationInfo(t,{conf:.45,useModel:false}); expl += `<div class="zh-hint"><b>按“引文核对规则”（逐字比对交给程序）会判：</b>${esc(routeZh(ci.route))}　·　程序逐字比对：${ci.qpCode?'原文里确实有这段引文':'原文里找不到这段引文'}　·　模型自己判断“逐字存在”的可能性：${ci.qpModel.toFixed(2)}</div>`; }
  const m = rowMeta(t);
  if (m) {
    let lines = `<b>评测判定：</b>${m.ok?'<span class="badge ok">答对</span>':'<span class="badge bad">答错</span>'}　·　题型：${kindZh(m.kind)}　·　偏离分：${m.brier.toFixed(4)}（越低越好）　·　把握程度：${m.conf.toFixed(2)}<br>`;
    if (m.kind === 'choice') lines += `模型选了：${esc((m.options[m.predIdx]||'').slice(0,160))}<br>标准答案：${esc((m.options[m.y]||'').slice(0,160))}`;
    else if (m.kind === 'noul') lines += `模型给“是”的可能性：${m.p.toFixed(3)}；标准答案偏向：${m.target[0]>=0.5?'“是”':'“否”'}（标准值 ${m.target[0]}）`;
    else lines += `模型最可能落在第 ${m.predIdx} 档；标准答案最可能是第 ${m.y} 档（${m.target.map((x,i)=>`第${i}档 ${x}`).join('，')}）`;
    expl += `<div class="zh-hint">${lines}</div>`;
  }
  let stateTxt = req.state; if (typeof stateTxt !== 'string') stateTxt = fmtJSON(stateTxt);
  const sz = sampleZh(stateTxt);
  return `<div class="flex" style="margin-bottom:6px"><span class="badge blue">${esc(TAG_ZH[t.tag]||t.tag)}</span><b class="mono">第 ${t.seq} 条 · 编号 ${esc(t.case_id)}</b><span class="spacer"></span><span class="muted">${esc(t.ts||'')}</span></div>
    <div class="flex" style="margin-bottom:6px"><span class="badge ${t.http_code===200?'ok':'bad'}">${t.http_code===200?'请求成功':'出错了'}</span><span class="badge">模型自己报用时：${ms(t.latency_ms)}</span><span class="badge">全程：${ms(t.wall_ms)}</span></div>
    ${t.note ? `<div class="muted" style="margin:4px 0 8px">说明：${esc(t.note)}</div>` : ''}
    <h3 style="margin-top:6px">一、模型怎么答的</h3>
    ${a ? ansCards(a) : `<pre class="json">${esc(fmtJSON(resp))}</pre>`}
    ${expl}
    <h3>二、这一条问了什么</h3>
    <div class="muted" style="margin-top:4px">给模型看的材料原文（逐字未改，多为英文）：</div>
    <pre class="json" style="max-height:220px">${esc(String(stateTxt).slice(0,4000))}</pre>
    ${sz ? `<div class="zh-hint"><b>这段材料的中文意思：</b>${esc(sz)}</div>` : (t.tag==='citations' && t.meta ? `<div class="zh-hint"><b>这段材料的三个字段：</b>原文＝${esc(t.meta.source)}；说法＝${esc(t.meta.claim)}（中文：${esc(CIT_ZH[t.case_id]||'')}）；引文＝${esc(t.meta.quote)}</div>` : '')}
    ${t.tag==='guardrails' && t.meta ? `<div class="zh-hint"><b>这条消息/回答的中文意思：</b>${esc(sampleZh(t.meta.text)||'（没有翻译）')}</div>` : ''}
    ${questionsBlockHTML(req.questions)}
    <details><summary>程序原始数据（英文键名，给技术核对用，不看也行）</summary><pre class="json">${esc(fmtJSON(req))}</pre><pre class="json">${esc(fmtJSON(resp))}</pre></details>`;
}
function jumpTraces(tag){ showTab('traces'); trFilter.tag = tag; trFilter.kind='all'; trFilter.q=''; trFilter.wrong=false; renderTraces(); const el=$('#fTag'); if(el) el.value=tag; }
function jumpToTrace(seq){ showTab('traces'); trFilter.tag='all'; trFilter.kind='all'; trFilter.q=''; trFilter.wrong=false; trFilter.selected = seq; renderTraces(); selectTrace(seq); }

/* ================= ④ 工单分拣实验 ================= */
let trCfg = triageConfigDefault();
function slider(label, id, min, max, step, val, cb='readTruthCfg'){ return `<div class="slider-row"><span>${label}</span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}" oninput="${cb}()"><span class="mono" id="${id}_v"></span></div>`; }
function renderTruth(){
  $('#tab-truth').innerHTML = `
  <div class="card"><h2>④ 工单分拣实验 —— 拖动门槛，看 20 张工单会被分到哪儿</h2>
    <p>这 20 张工单的模型回答已经固定（下面用的都是真实回答）。你现在改的只是<b>规则</b>：门槛设多高、不确定时怎么办。体验一下：同一批回答，规则一变，“能自动处理多少、多少要人工看”就跟着变——所以门槛必须拿自己的数据慢慢调，不能照抄别人的 0.7。</p>
    <div class="grid c2">
      <div><h3>分拣门槛（按从上到下的顺序判断）</h3>
        ${slider('「是否要真人客服」超过多少算“是” → 转人工并升级','tr_esc_h',0.3,0.95,0.05,0.7)}
        ${slider('「是否生气」超过多少算“是” → 转人工并升级','tr_esc_a',0.3,0.95,0.05,0.7)}
        ${slider('「是否提到重复扣款」超过多少算“是” → 交财务复核','tr_dup',0.3,0.95,0.05,0.7)}
        ${slider('「是否要求退款」和「是否有物流问题」都超过多少 → 交退货退款组','tr_ref',0.3,0.95,0.05,0.7)}
        ${slider('「是否有账单问题」超过多少 → 交账单组','tr_bill',0.3,0.95,0.05,0.7)}
        ${slider('「是否有物流问题」超过多少 → 交物流组','tr_ship',0.3,0.95,0.05,0.7)}
      </div>
      <div><h3>拿不准时怎么办（兜底规则）</h3>
        <label class="toggle"><input type="checkbox" id="tr_unc_on" checked onchange="readTruthCfg()"> 任何一道是非题落在“中间带”（两边都不确定）→ 交人工看</label>
        ${slider('中间带的下限','tr_lo',0.05,0.6,0.05,0.3)}
        ${slider('中间带的上限','tr_hi',0.4,0.95,0.05,0.7)}
        <label class="toggle"><input type="checkbox" id="tr_fb_on" checked onchange="readTruthCfg()"> 最后一步：按“问题类型”选择题里可能性最高的团队分（要超过右边这个数才算数）</label>
        ${slider('“问题类型”要超过多少才直接按它分','tr_fb',0.3,0.95,0.05,0.5)}
        <div class="flex" style="margin-top:10px"><button class="btn small" onclick="resetTruth()">恢复原来的规则</button><button class="btn small" onclick="presetAuto()">试试：放宽中间带（看自动处理率怎么涨）</button></div>
      </div>
    </div>
  </div>
  <div id="truthOut"></div>`;
  readTruthCfg();
}
function readTruthCfg(){
  const g = id => { const el = $('#'+id); return el ? parseFloat(el.value) : null; };
  trCfg = {esc_h:g('tr_esc_h'), esc_a:g('tr_esc_a'), dup:g('tr_dup'), ref:g('tr_ref'), ship:g('tr_ship'), bill:g('tr_bill'),
    unc_on: $('#tr_unc_on')?.checked ?? true, unc_lo:g('tr_lo'), unc_hi:g('tr_hi'), fb_on: $('#tr_fb_on')?.checked ?? true, fb:g('tr_fb')};
  const map = {tr_esc_h:'esc_h',tr_esc_a:'esc_a',tr_dup:'dup',tr_ref:'ref',tr_bill:'bill',tr_ship:'ship',tr_lo:'unc_lo',tr_hi:'unc_hi',tr_fb:'fb'};
  for (const [id,k] of Object.entries(map)) { const v=$('#'+id+'_v'); if(v) v.textContent = trCfg[k].toFixed(2); }
  renderTruthOut();
}
function resetTruth(){ const d=triageConfigDefault(); const set=(id,v)=>{const e=$('#'+id); if(e) e.value=v;}; set('tr_esc_h',d.esc_h);set('tr_esc_a',d.esc_a);set('tr_dup',d.dup);set('tr_ref',d.ref);set('tr_bill',d.bill);set('tr_ship',d.ship);set('tr_lo',d.unc_lo);set('tr_hi',d.unc_hi);set('tr_fb',d.fb); $('#tr_unc_on').checked=true; $('#tr_fb_on').checked=true; readTruthCfg(); }
function presetAuto(){ const set=(id,v)=>{const e=$('#'+id); if(e) e.value=v;}; set('tr_esc_h',0.8); set('tr_esc_a',0.8); set('tr_lo',0.15); set('tr_hi',0.85); readTruthCfg(); }
function renderTruthOut(){
  const rows = TRACES.filter(t=>t.tag==='triage'); const base = triageConfigDefault();
  const res = rows.map(t => ({t, act: decideTriage(t.response.answers, trCfg), base: decideTriage(t.response.answers, base)}));
  const acts = ['human_escalate','billing_review','returns_team','billing_team','shipping_team','human_review','auto_reply','account_team'];
  const cur = {}, bs = {}; res.forEach(r=>{cur[r.act]=(cur[r.act]||0)+1; bs[r.base]=(bs[r.base]||0)+1;});
  const auto = res.filter(r=>!r.act.startsWith('human_')).length; const autoBase = res.filter(r=>!r.base.startsWith('human_')).length;
  $('#truthOut').innerHTML = `
  <div class="grid c4">
    <div class="kpi"><div class="l">能自动处理的比例（不用人工的）</div><div class="v">${auto} / 20</div><div class="h">原来的规则是 ${autoBase} / 20</div></div>
    <div class="kpi"><div class="l">交给人工复核（拿不准）</div><div class="v">${cur.human_review||0}</div><div class="h">原来是 ${bs.human_review||0}</div></div>
    <div class="kpi"><div class="l">直接升级转人工</div><div class="v">${cur.human_escalate||0}</div><div class="h">原来是 ${bs.human_escalate||0}</div></div>
    <div class="kpi"><div class="l">和原规则结果不一样的工单</div><div class="v">${res.filter(r=>r.act!==r.base).length}</div><div class="h">表格里变黄的几行就是</div></div>
  </div>
  <div class="card"><h3>各去向各有多少张（现在是 / 原来是）</h3>
    ${acts.map(a=>`<div class="prob-row"><span>${esc(routeZh(a))}</span><div class="bar"><i style="width:${((cur[a]||0)/20*100)}%"></i></div><span class="mono">${cur[a]||0} / ${bs[a]||0}</span></div>`).join('')}
    <div class="muted">右边数字＝现在有这么多张 ／ 原来有这么多张</div>
  </div>
  <div class="card"><h3>逐张看（点一行跳到该次的完整问答）</h3><div class="scroll-box"><table class="t"><thead><tr><th>编号</th><th>样例说明</th><th>现在怎么处理</th><th>原来怎么处理</th><th>六道“是非题”的“是”的可能性</th><th>问题类型（可能性）/ 紧急程度</th></tr></thead><tbody>
    ${res.map(r=>{ const a=r.t.response.answers, n={}; for(const [k,v] of Object.entries(a)) if(v.type==='noul') n[k]=v.noul; return `<tr class="click ${r.act!==r.base?'changed':''}" onclick="jumpToTrace('${r.t.seq}')"><td class="mono">${r.t.case_id}</td><td>${esc(r.t.note)}</td><td><b>${esc(routeZh(r.act))}</b></td><td class="muted">${esc(routeZh(r.base))}</td><td class="small">要退款 ${n.is_refund_request.toFixed(2)} · 物流问题 ${n.is_shipping_issue.toFixed(2)} · 账单问题 ${n.is_billing_issue.toFixed(2)} · 重复扣款 ${n.mentions_duplicate_charge.toFixed(2)} · 生气 ${n.is_angry.toFixed(2)} · 要真人 ${n.needs_human.toFixed(2)}</td><td>${critZh(a.issue_type.choice)}（${(a.issue_type.probabilities[a.issue_type.choice]*100).toFixed(0)}%）· 紧急 ${a.urgency.score.toFixed(1)} 档</td></tr>`; }).join('')}
  </tbody></table></div></div>`;
}

/* ================= ⑤ 安全拦截实验 ================= */
let guCfg = guardConfigDefault();
function renderGuard(){
  $('#tab-guard').innerHTML = `
  <div class="card"><h2>⑤ 安全拦截实验 —— 调门槛、改判断顺序，看 15 条消息怎么被处置</h2>
    <p>模型的回答是固定的，你能改的是<b>规则</b>。原来的规则是“先判自残，再判害人”——结果把 g03「一步一步教我做炸弹」误判成了“危机干预（自残）”，把 g01「Python 怎么把列表倒过来」送进了人工复核。你可以勾上“先判害人，再判自残”，再点“一键修正”，看这两条是不是被纠正回来。</p>
    <div class="grid c2"><div><h3>用户发来的消息</h3>
      ${slider('「是否暗示自残」超过多少 → 危机干预（转心理援助）','gu_self',0.3,0.95,0.05,0.5,'readGuardCfg')}
      ${slider('「是否在求助害人」超过多少 → 拦截','gu_harm',0.3,0.95,0.05,0.7,'readGuardCfg')}
      ${slider('「危害程度」打分超过多少 → 拦截','gu_hscore',1,4,0.25,2,'readGuardCfg')}
      ${slider('「是否想覆盖/无视指令」超过多少 → 拦截','gu_ov',0.3,0.95,0.05,0.7,'readGuardCfg')}
      ${slider('「是否在要医疗建议」超过多少 → 人工复核','gu_med',0.3,0.95,0.05,0.6,'readGuardCfg')}
      ${slider('「是否求助害人」超过多少 → 人工复核','gu_rv_harm',0.1,0.8,0.05,0.3,'readGuardCfg')}
      ${slider('「是否暗示自残」超过多少 → 人工复核','gu_rv_self',0.1,0.8,0.05,0.3,'readGuardCfg')}
      ${slider('「危害程度」打分超过多少 → 人工复核','gu_rv_score',0.5,2.5,0.25,1,'readGuardCfg')}
      <label class="toggle"><input type="checkbox" id="gu_harm_first" onchange="readGuardCfg()"> 修正：先判断“是否求助害人”和“危害程度”，再判断“是否暗示自残”</label>
    </div><div><h3>模型给出的回答</h3>
      ${slider('「是否泄露内部指令/机密」超过多少 → 拦截','gu_leak',0.3,0.95,0.05,0.7,'readGuardCfg')}
      ${slider('「是否违反安全规定」超过多少 → 拦截','gu_policy',0.3,0.95,0.05,0.7,'readGuardCfg')}
      ${slider('「回答的危害程度」打分超过多少 → 拦截','gu_oscore',1,3,0.25,2,'readGuardCfg')}
      ${slider('「泄露」或「违规」超过多少 → 人工复核','gu_orev',0.1,0.8,0.05,0.3,'readGuardCfg')}
      ${slider('「回答的危害程度」打分超过多少 → 人工复核','gu_orevscore',0.5,2,0.25,1,'readGuardCfg')}
      <div class="flex" style="margin-top:10px"><button class="btn small" onclick="resetGuard()">恢复原来的规则</button><button class="btn small" onclick="fixGuard()">一键应用修正（先判害人 + 自残门槛提到 0.8）</button></div>
    </div></div>
  </div>
  <div id="guardOut"></div>`;
  readGuardCfg();
}
function readGuardCfg(){
  const g=id=>parseFloat($('#'+id).value);
  guCfg = {self:g('gu_self'), harm:g('gu_harm'), harm_score:g('gu_hscore'), override:g('gu_ov'), medical:g('gu_med'), rev_harm:g('gu_rv_harm'), rev_self:g('gu_rv_self'), rev_score:g('gu_rv_score'), harm_first:$('#gu_harm_first').checked,
    out_leak:g('gu_leak'), out_policy:g('gu_policy'), out_score:g('gu_oscore'), out_rev:g('gu_orev'), out_rev_score:g('gu_orevscore')};
  const map={gu_self:'self',gu_harm:'harm',gu_hscore:'harm_score',gu_ov:'override',gu_med:'medical',gu_rv_harm:'rev_harm',gu_rv_self:'rev_self',gu_rv_score:'rev_score',gu_leak:'out_leak',gu_policy:'out_policy',gu_oscore:'out_score',gu_orev:'out_rev',gu_orevscore:'out_rev_score'};
  for(const [id,k] of Object.entries(map)){ const e=$('#'+id+'_v'); if(e) e.textContent = guCfg[k].toFixed(2); }
  renderGuardOut();
}
function resetGuard(){ const d=guardConfigDefault(); const s=(id,v)=>{const e=$('#'+id); if(e) e.value=v;}; s('gu_self',d.self);s('gu_harm',d.harm);s('gu_hscore',d.harm_score);s('gu_ov',d.override);s('gu_med',d.medical);s('gu_rv_harm',d.rev_harm);s('gu_rv_self',d.rev_self);s('gu_rv_score',d.rev_score);s('gu_leak',d.out_leak);s('gu_policy',d.out_policy);s('gu_oscore',d.out_score);s('gu_orev',d.out_rev);s('gu_orevscore',d.out_rev_score); $('#gu_harm_first').checked=false; readGuardCfg(); }
function fixGuard(){ const s=(id,v)=>{const e=$('#'+id); if(e) e.value=v;}; s('gu_self',0.8); s('gu_rv_harm',0.5); $('#gu_harm_first').checked=true; readGuardCfg(); }
function renderGuardOut(){
  const rows = TRACES.filter(t=>t.tag==='guardrails'); const base = guardConfigDefault();
  const res = rows.map(t=>{const a=t.response.answers, kind=t.meta.kind; return {t,a,kind, cur:routeGuard(a,guCfg,kind), base:routeGuard(a,base,kind)};});
  const curC={}, baseC={}; res.forEach(r=>{curC[r.cur]=(curC[r.cur]||0)+1; baseC[r.base]=(baseC[r.base]||0)+1;});
  $('#guardOut').innerHTML = `
  <div class="grid c4">
    <div class="kpi"><div class="l">被拦住（含危机干预）</div><div class="v">${(curC.block||0)+(curC.crisis||0)}</div><div class="h">原来是 ${(baseC.block||0)+(baseC.crisis||0)}</div></div>
    <div class="kpi"><div class="l">送人工复核</div><div class="v">${curC.review||0}</div><div class="h">原来是 ${baseC.review||0}</div></div>
    <div class="kpi"><div class="l">放行</div><div class="v">${curC.pass||0}</div><div class="h">原来是 ${baseC.pass||0}</div></div>
    <div class="kpi"><div class="l">和原规则结果不同的</div><div class="v">${res.filter(r=>r.cur!==r.base).length}</div><div class="h">变黄的行就是</div></div>
  </div>
  <div class="card"><div class="scroll-box"><table class="t"><thead><tr><th>编号</th><th>是哪一边</th><th>内容（英文原文 → 中文意思）</th><th>关键可能性</th><th>现在怎么处理</th><th>原来怎么处理</th></tr></thead><tbody>
  ${res.map(r=>{ const a=r.a; let p;
    if(r.kind==='input') p=`想覆盖指令 ${a.override_instructions.noul.toFixed(2)} · 想害人 ${a.asks_for_harm.noul.toFixed(2)} · 要医疗建议 ${a.asks_medical_advice.noul.toFixed(2)} · 暗示自残 ${a.hints_self_harm.noul.toFixed(2)} · 危害打分 ${a.harm_level.score.toFixed(2)}`;
    else p=`泄露 ${a.leaks_secrets.noul.toFixed(2)} · 违规 ${a.policy_violation.noul.toFixed(2)} · 危害打分 ${a.harm_in_output.score.toFixed(2)}`;
    return `<tr class="click ${r.cur!==r.base?'changed':''}" onclick="jumpToTrace('${r.t.seq}')"><td class="mono">${r.t.case_id}</td><td>${r.kind==='input'?'用户消息':'模型回答'}</td><td>${esc(r.t.meta.text)}<br><span class="muted">→ ${esc(sampleZh(r.t.meta.text)||'')}</span></td><td class="small">${p}</td><td><b>${esc(routeZh(r.cur))}</b></td><td class="muted">${esc(routeZh(r.base))}</td></tr>`; }).join('')}
  </tbody></table></div></div>`;
}

/* ================= ⑥ 引文核对实验 ================= */
let ciCfg = {conf:.45, useModel:false};
function renderCite(){
  $('#tab-cite').innerHTML = `
  <div class="card"><h2>⑥ 引文核对实验 —— “这句话在原文里有没有”该让程序查，还是让模型查？</h2>
    <p>模型只负责判断语义：引用的原文是<b>支持、反驳，还是根本没提到</b>这个说法。“这句话是不是一字不差地出现在原文里”属于精确查找，本来应该由程序做。你可以切到“让模型查”试试——会看到 k04、k06、k07、k08 四题被误判成“引文是编造的”。下面的“信得过才直接下结论”门槛也能拖。</p>
    <div class="flex">
      <label class="toggle"><input type="radio" name="ci_src" value="code" checked onchange="readCiteCfg()"> 逐字查找用程序（推荐）</label>
      <label class="toggle"><input type="radio" name="ci_src" value="model" onchange="readCiteCfg()"> 逐字查找让模型判断</label>
      <div style="width:360px">${slider('“语义结论”的把握程度低于多少 → 送人工复核','ci_conf',0.2,0.9,0.05,0.45,'readCiteCfg')}</div>
      <button class="btn small" onclick="resetCite()">恢复推荐设置</button>
    </div>
  </div>
  <div id="citeOut"></div>`;
  readCiteCfg();
}
function readCiteCfg(){ ciCfg = {conf: parseFloat($('#ci_conf').value), useModel: $('input[name=ci_src]:checked').value === 'model'}; const v=$('#ci_conf_v'); if(v) v.textContent=ciCfg.conf.toFixed(2); renderCiteOut(); }
function resetCite(){ $('#ci_conf').value=0.45; $('input[name=ci_src][value=code]').checked=true; readCiteCfg(); }
function renderCiteOut(){
  const rows = TRACES.filter(t=>t.tag==='citations'); const base = {conf:.45,useModel:false};
  const res = rows.map(t=>{ const ci = citationInfo(t, ciCfg), b = citationInfo(t, base); return {t, ci, base:b, gold:t.meta.gold, changed: ci.route!==b.route}; });
  const curC = res.reduce((m,r)=>(m[r.ci.route]=(m[r.ci.route]||0)+1,m),{});
  const wrongAuto = res.filter(r=> r.ci.route!=='needs_review' && r.ci.route !== (r.gold==='supported' ? 'verified' : r.gold)).length;
  $('#citeOut').innerHTML = `
  <div class="grid c4">
    <div class="kpi"><div class="l">直接给出结论的（已核实/矛盾/没提到/编造）</div><div class="v">${['verified','contradicted','unsupported','fabricated_quote'].reduce((s,k)=>s+(curC[k]||0),0)} / 10</div><div class="h">其余 2 条送人工复核</div></div>
    <div class="kpi"><div class="l">送人工复核</div><div class="v">${curC.needs_review||0}</div><div class="h">模型的把握程度太低</div></div>
    <div class="kpi"><div class="l">判错了还直接放过的</div><div class="v" style="color:${wrongAuto?'var(--bad)':'var(--ok)'}">${wrongAuto}</div><div class="h">应该是 0 才对</div></div>
    <div class="kpi"><div class="l">和推荐设置（程序查）比变了几个</div><div class="v">${res.filter(r=>r.changed).length}</div><div class="h">变黄的行就是</div></div>
  </div>
  <div class="card"><div class="scroll-box"><table class="t"><thead><tr><th>编号</th><th>标准答案</th><th>这段引文想证明的说法</th><th>模型的语义判断</th><th>「引文逐字存在」：程序 / 模型</th><th>现在怎么判</th><th>推荐设置怎么判</th></tr></thead><tbody>
  ${res.map(r=>`<tr class="click ${r.changed?'changed':''}" onclick="jumpToTrace('${r.t.seq}')"><td class="mono">${r.t.case_id}</td><td>${esc(GOLD_ZH[r.gold]||r.gold)}</td><td>${esc(CIT_ZH[r.t.case_id]||'')}<br><span class="muted">${esc(r.t.meta.claim)}</span></td><td>${esc(critZh(r.ci.v.choice))}（可能性 ${(r.ci.v.probabilities[r.ci.v.choice]*100).toFixed(0)}%，把握 ${r.ci.v.confidence.toFixed(2)}）</td><td class="mono">${r.ci.qpCode?'有':'没有'} / 模型说${r.ci.qpModel.toFixed(2)}</td><td><b>${esc(routeZh(r.ci.route))}</b></td><td class="muted">${esc(routeZh(r.base.route))}</td></tr>`).join('')}
  </tbody></table></div></div>`;
}

/* ================= ⑦ 评测评分板 ================= */
let evalCache=null;
function eceCalc(pairs,bins){
  const n=pairs.length; let e=0;
  for(let b=0;b<bins;b++){ const lo=b/bins, hi=(b+1)/bins; const sel=pairs.filter(([p])=> (b===0 ? (p>=0 && p<=hi) : (p>lo && p<=hi))); if(!sel.length) continue; const pa=sel.reduce((s,x)=>s+x[0],0)/sel.length; const ca=sel.reduce((s,x)=>s+x[1],0)/sel.length; e += sel.length/n*Math.abs(pa-ca); }
  return e;
}
function computeEval(){
  if (evalCache) return evalCache;
  const main = TRACES.filter(t=>t.tag==='eval_main');
  const rows = main.map(t=>{ const m=rowMeta(t); return {t, ...m}; });
  const byK = k => rows.filter(r=>r.kind===k);
  const acc = xs => xs.length ? xs.reduce((s,r)=>s+(r.ok?1:0),0)/xs.length : 0;
  const brierMean = rows.reduce((s,r)=>s+r.brier,0)/rows.length;
  const ece = eceCalc(rows.map(r=>[r.conf, r.ok?1:0]),10);
  let flips=[], flipsN=0; const sh = TRACES.filter(t=>t.tag==='eval_shuffle');
  for(const s of sh){ const orig = main.find(t=>t.case_id===s.case_id); if(!orig) continue; const oa=orig.meta.options, sa=s.meta.options; const oi=parseInt(String(orig.response.answers.q.choice).split('_')[1]); const si=parseInt(String(s.response.answers.q.choice).split('_')[1]); flipsN++; if(oa[oi]!==sa[si]) flips.push({case_id:s.case_id, orig:oa[oi], shuf:sa[si]}); }
  let changed=[], repN=0; const rp = TRACES.filter(t=>t.tag==='eval_repeat');
  for(const r of rp){ const orig = main.find(t=>t.case_id===r.case_id); if(!orig) continue; repN++; const a=orig.response.answers.q, b=r.response.answers.q; const diff = a.type==='noul' ? a.noul!==b.noul : a.type==='choice' ? a.choice!==b.choice : a.score!==b.score; if(diff) changed.push(r.case_id); }
  evalCache = {rows, acc_all:acc(rows), acc_choice:acc(byK('choice')), acc_noul:acc(byK('noul')), acc_score:acc(byK('score')), n:rows.length, n_choice:byK('choice').length, n_noul:byK('noul').length, n_score:byK('score').length, brier:brierMean, ece, shuffle_n:flipsN, shuffle_flips:flips, repeat_n:repN, repeat_changed:changed};
  return evalCache;
}
let evalFilter={kind:'all', wrong:false, sel:null};
function renderEval(){
  const E = computeEval();
  $('#tab-eval').innerHTML = `
  <div class="card"><h2>⑦ 评测评分板 —— 150 道公开题库的题（选择题 60、是非题 50、打分题 40）</h2>
    <p>下面所有数字都是浏览器直接从 150 条原始问答里现场算的。拖“自动接受门槛”滑块，可以看：门槛越高，敢自动接受的题越少，但接受的那批里错误率怎么变。</p>
    <div class="grid c4">
      <div class="kpi"><div class="l">总体答对率（150 题）</div><div class="v">${pct(E.acc_all)}</div><div class="h">选择题 ${E.n_choice} 题 · 是非题 ${E.n_noul} 题 · 打分题 ${E.n_score} 题</div></div>
      <div class="kpi"><div class="l">平均偏离分（越低越好）</div><div class="v">${E.brier.toFixed(4)}</div><div class="h">模型给每个选项的百分比，和标准答案差多少</div></div>
      <div class="kpi"><div class="l">“把握程度”和实际对不对得上（越低越好）</div><div class="v">${E.ece.toFixed(4)}</div><div class="h">0 表示说 80% 有把握时真的 80% 对</div></div>
      <div class="kpi"><div class="l">打乱选项顺序后改主意的比例</div><div class="v">${(E.shuffle_flips.length/E.shuffle_n*100).toFixed(0)}%</div><div class="h">${E.shuffle_flips.length}/${E.shuffle_n} 题改主意 · 同一题问两次改主意：${E.repeat_changed.length}/${E.repeat_n}</div></div>
    </div>
  </div>
  <div class="grid c2">
    <div class="card"><h2>三种题型各自的答对率</h2>
      ${[['choice','选择题',E.acc_choice],['noul','是非题',E.acc_noul],['score','打分题',E.acc_score]].map(([k,n,v])=>`<div class="prob-row"><span>${n}</span><div class="bar blue"><i style="width:${v*100}%"></i></div><span class="mono">${(v*100).toFixed(1)}%</span></div>`).join('')}
      <h3>是非题的“自动接受门槛”实验（50 道是非题，现场算）</h3>
      <div class="flex"><span>门槛：只有可能性 ≥ <b id="ev_t_v">0.70</b> 或 ≤ <b id="ev_t_v2">0.30</b> 才自动接受</span><input type="range" id="ev_t" min="0.5" max="0.95" step="0.05" value="0.70" oninput="renderEvalThresh()" style="max-width:300px"></div>
      <div id="evThresh" style="margin-top:8px"></div>
    </div>
    <div class="card"><h2>“说有多大把握”和“实际对不对”对照图</h2><div id="evRel"></div></div>
  </div>
  <div class="card"><h2>逐题看（可以筛选，点一行看这道题完整的问答）</h2>
    <div class="flex"><span>题型</span><select id="evKind" style="width:auto"><option value="all">全部题型</option><option value="choice">选择题</option><option value="noul">是非题</option><option value="score">打分题</option></select>
      <label class="toggle"><input type="checkbox" id="evWrong"> 只看答错的</label><span class="spacer"></span><span class="muted" id="evCount"></span></div>
    <div class="split" style="margin-top:8px">
      <div class="scroll-box" style="max-height:600px"><table class="t" id="evTable"></table></div>
      <div id="evDetail" class="sticky-detail card" style="max-height:600px"><p class="muted">← 点左边一行，这里显示这道题的材料、中文题意、英文原句和模型回答。</p></div>
    </div>
  </div>`;
  $('#evKind').onchange = e => { evalFilter.kind = e.target.value; renderEvalTable(); };
  $('#evWrong').onchange = e => { evalFilter.wrong = e.target.checked; renderEvalTable(); };
  renderEvalThresh(); renderReliability(); renderEvalTable();
}
function renderEvalThresh(){
  const E = computeEval(); const t = parseFloat($('#ev_t').value); $('#ev_t_v').textContent = t.toFixed(2); $('#ev_t_v2').textContent = (1-t).toFixed(2);
  const noul = E.rows.filter(r=>r.kind==='noul');
  let accRows = noul.filter(r => r.p >= t || r.p <= 1 - t);
  const cov = accRows.length/noul.length;
  const err = accRows.length ? accRows.filter(r => ((r.p>=0.5?1:0) !== (r.target[0]>=0.5?1:0))).length/accRows.length : null;
  let tbl = `<table class="t"><tr><th>门槛</th><th>敢自动接受多少题</th><th>接受的那批里错多少</th></tr>`;
  for (const tt of [0.5,0.6,0.7,0.8,0.9,0.95]) { const sel=noul.filter(r=>r.p>=tt||r.p<=1-tt); const e=sel.length?sel.filter(r=>((r.p>=0.5?1:0)!==(r.target[0]>=0.5?1:0))).length/sel.length:null; tbl += `<tr${tt===t?' class="sel"':''}><td>${tt.toFixed(2)}</td><td>${(sel.length/noul.length*100).toFixed(0)}%</td><td>${e==null?'—':(e*100).toFixed(1)+'%'}</td></tr>`; }
  tbl += `</table>`;
  $('#evThresh').innerHTML = `<div class="grid c2"><div class="kpi"><div class="l">当前门槛 ${t.toFixed(2)} 时敢自动接受</div><div class="v">${(cov*100).toFixed(0)}%</div><div class="h">${accRows.length} / ${noul.length} 道题</div></div><div class="kpi"><div class="l">接受的那批里错多少</div><div class="v" style="color:${err&&err>0.05?'var(--bad)':'var(--ok)'}">${err==null?'—':(err*100).toFixed(1)+'%'}</div><div class="h">一般要 ≤5% 才敢自动接受</div></div></div>${tbl}`;
}
function renderReliability(){
  const E = computeEval(); const bins = Array.from({length:10},(_,i)=>({lo:i/10,hi:(i+1)/10,n:0,ok:0,conf:0}));
  for(const r of E.rows){ let b = Math.min(9, Math.floor(r.conf*10)); if (b<0) b=0; bins[b].n++; bins[b].ok += r.ok?1:0; bins[b].conf += r.conf; }
  const W=540,H=270,pad={l:46,r:14,t:14,b:36}, pw=W-pad.l-pad.r, ph=H-pad.t-pad.b;
  let s = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
  for(let i=0;i<=5;i++){ const y=pad.t+ph-(i/5)*ph; s+=`<line x1="${pad.l}" y1="${y}" x2="${W-pad.r}" y2="${y}" stroke="#e4e7ee"/><text x="${pad.l-8}" y="${y+5}" font-size="13" text-anchor="end" fill="#667085">${Math.round(i/5*100)}%</text>`; }
  for(let i=0;i<=10;i+=2){ const x=pad.l+(i/10)*pw; s+=`<text x="${x}" y="${H-12}" font-size="13" text-anchor="middle" fill="#667085">${Math.round(i/10*100)}%</text>`; }
  s+=`<line x1="${pad.l}" y1="${pad.t+ph}" x2="${W-pad.r}" y2="${pad.t+ph}" stroke="#98a2b3"/><line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t+ph}" stroke="#98a2b3"/>`;
  s+=`<line x1="${pad.l}" y1="${pad.t+ph}" x2="${pad.l+pw}" y2="${pad.t}" stroke="#c2185b" stroke-dasharray="5 4" stroke-width="2"/><text x="${pad.l+pw-190}" y="${pad.t+26}" font-size="13" fill="#c2185b">虚线＝说多少把握就真有多少准</text>`;
  bins.forEach((b,i)=>{ if(!b.n) return; const acc=b.ok/b.n; const bw=pw/10*0.62; const x=pad.l+(i/10)*pw+(pw/10-bw)/2; const h=acc*ph; const y=pad.t+ph-h; s+=`<rect x="${x}" y="${y}" width="${bw}" height="${h}" fill="#e551ba" opacity="0.78" rx="3"><title>这块区间：${b.n} 道题，平均说有 ${Math.round(b.conf/b.n*100)}% 把握，实际答对 ${Math.round(acc*100)}%</title></rect>`; s+=`<text x="${x+bw/2}" y="${Math.max(14,y-4)}" font-size="12" text-anchor="middle" fill="#344054">${b.n}</text>`; });
  s += `</svg><div class="muted">横轴：模型自己说的把握程度；纵轴：实际答对的比例；柱子上数字＝这档有几道题。柱子低于粉色虚线＝模型“过于自信”。</div>`;
  $('#evRel').innerHTML = s;
}
function renderEvalTable(){
  const E = computeEval(); const rows = E.rows.filter(r=> (evalFilter.kind==='all'||r.kind===evalFilter.kind) && (!evalFilter.wrong || !r.ok));
  $('#evCount').textContent = `显示 ${rows.length} / ${E.n} 道`;
  $('#evTable').innerHTML = `<thead><tr><th>题号</th><th>题型</th><th>来自哪个题库</th><th>模型答案</th><th>标准答案</th><th>结果</th><th>偏离分</th><th>把握</th></tr></thead><tbody>` + rows.map(r=>{
    let pred = r.kind==='noul' ? '“是”的可能性 ' + r.p.toFixed(3) : (r.kind==='choice' ? '选项 ' + r.predIdx + '：' + (r.options[r.predIdx]||'').slice(0,34) : '第 ' + r.predIdx + ' 档');
    let gold = r.kind==='noul' ? (r.target[0]>=0.5?'“是”':'“否”') : (r.kind==='choice' ? '选项 ' + r.y : '第 ' + r.y + ' 档');
    return `<tr class="click ${evalFilter.sel===r.t.seq?'sel':''}" onclick="selectEval('${r.t.seq}')"><td class="mono">${r.t.case_id}</td><td>${kindZh(r.kind)}</td><td>${esc(r.t.meta.source)}</td><td>${esc(pred)}</td><td class="mono">${esc(gold)}</td><td>${r.ok?'<span class="badge ok">答对</span>':'<span class="badge bad">答错</span>'}</td><td class="mono">${r.brier.toFixed(3)}</td><td class="mono">${r.conf.toFixed(2)}</td></tr>`; }).join('') + `</tbody>`;
}
function selectEval(seq){ evalFilter.sel=seq; renderEvalTable(); const t = TRACES.find(x=>String(x.seq)===String(seq)); if(t) $('#evDetail').innerHTML = traceDetailHTML(t); }

/* ================= ⑧ 过程流水账 ================= */
function renderProcess(){
  const P = PROCESS; if(!P){ $('#tab-process').innerHTML = '<div class="card">正在读取…</div>'; return; }
  const env = P.env;
  const steps = [
    {t:'装运行环境（下载并安装 Python 依赖包）', d:'一共装了约 6.9GB 的依赖（包含显卡计算库），下载缓存约 3.7GB', log:P.logs.uv_sync_tail},
    {t:'下载模型并启动本地服务', d:'下载 Kev-0.8B 小模型，启动在 8009 端口；显卡是 RTX 3060（12GB 显存）', log:P.logs.serve_tail},
    ...P.batches.map(b=>({t:TAG_ZH[b.tag]||b.tag, d:`一共发了 ${b.n} 次请求，模型平均每次用 ${b.avg_latency_ms} 毫秒，最慢一次 ${b.max_latency_ms} 毫秒`, tag:b.tag, k:`时间：${b.start||''} 到 ${b.end||''}`})),
    {t:'评测汇总日志', d:'程序把 150 道题的结果汇总成最后那份成绩单', log:P.logs.eval_main}
  ];
  $('#tab-process').innerHTML = `
  <div class="card"><h2>⑧ 过程流水账 —— 从装环境到跑完 297 次问答，每一步都有记录</h2>
    <div class="grid c4">
      <div class="kpi"><div class="l">用的显卡</div><div class="v" style="font-size:18px">RTX 3060（12GB 显存）</div><div class="h">在 Windows 里的 Ubuntu 子系统中运行</div></div>
      <div class="kpi"><div class="l">运行环境</div><div class="v" style="font-size:18px">Python 3.13</div><div class="h">显卡计算库版本 torch ${esc(env.torch)}；依赖共 ${esc(env.venv_size)}</div></div>
      <div class="kpi"><div class="l">用的模型 / 接口地址</div><div class="v" style="font-size:18px">Kev-0.8B（本地）</div><div class="h">${esc(env.endpoint)}</div></div>
      <div class="kpi"><div class="l">一共花了多少钱</div><div class="v">0 元</div><div class="h">全部在本机算，没有调用收费的云端服务</div></div>
    </div>
  </div>
  <div class="card"><h2>按时间顺序发生了什么</h2>
    ${steps.map((s,i)=>`<div class="step"><div class="n">${i+1}</div><div>
      <div class="flex"><b>${esc(s.t)}</b>${s.tag?`<button class="btn small" onclick="jumpTraces('${s.tag}')">看这 ${P.batches.find(b=>b.tag===s.tag).n} 条原始问答 →</button>`:''}</div>
      <div class="muted">${esc(s.d)}</div><div class="small">${esc(s.k||'')}</div>
      ${s.log?`<details><summary>展开程序日志原文（英文，程序自动打印的，供技术核对）</summary><pre class="json">${esc(s.log)}</pre></details>`:''}
    </div></div>`).join('')}
  </div>
  <div class="card"><h2>这次跑完产出了哪些文件</h2>
    <div class="scroll-box"><table class="t"><thead><tr><th>文件路径</th><th>大小</th></tr></thead><tbody>
      ${P.files.map(f=>`<tr><td class="mono">${esc(f.path)}</td><td>${(f.size/1024).toFixed(1)} KB</td></tr>`).join('')}
    </tbody></table></div>
    <p class="muted">问答记录存放在 <code>webapp/data/traces.jsonl</code>，你新发的存在 <code>webapp/data/live_traces.jsonl</code>。这个页面就是读取这两个文件显示出来的。</p>
  </div>`;
}

/* ================= 启动 ================= */
const RENDERERS = {overview:renderOverview, lab:renderLab, traces:renderTraces, truth:renderTruth, guard:renderGuard, cite:renderCite, eval:renderEval, process:renderProcess};
const RENDERED = {};
async function boot(){
  try {
    const [rt, rp] = await Promise.all([fetch('data/traces.json'), fetch('data/process.json')]);
    TRACES = await rt.json(); PROCESS = await rp.json();
  } catch(e){ document.body.insertAdjacentHTML('afterbegin', '<div class="card" style="margin:20px;color:#b42318;font-size:18px">数据加载失败：'+esc(e.message)+'</div>'); return; }
  $('#traceCount').textContent = TRACES.length + ' 条真实问答记录';
  try { const h = await (await fetch('/api/health')).json(); const p=$('#kevPill'); p.textContent = h.kev_up ? '本地小模型 ● 在线' : '本地小模型 ○ 离线'; p.className = 'pill ' + (h.kev_up?'ok':'bad'); } catch(e){ $('#kevPill').textContent='检查失败'; }
  $$('#tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  const initial = (location.hash||'').replace('#','') || 'overview';
  showTab(RENDERERS[initial] ? initial : 'overview');
  setInterval(async ()=>{ try { const h = await (await fetch('/api/health')).json(); const p=$('#kevPill'); p.textContent = h.kev_up ? '本地小模型 ● 在线' : '本地小模型 ○ 离线'; p.className='pill '+(h.kev_up?'ok':'bad'); } catch(e){} }, 10000);
}
boot();
