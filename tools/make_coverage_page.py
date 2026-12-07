"""Coverage audit page: what happens to every in-scope manual sentence (taught as a card, explained by a lesson, or removed with a reason).
Usage: python3 tools/make_coverage_page.py OUT.html"""
import json, os, sys, collections, html
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
C = f'{ROOT}/content'
cov = json.load(open(f'{C}/verified/facts/coverage.json'))
plan = json.load(open(f'{C}/verified/facts/plan.json'))
facts = json.load(open(f'{ROOT}/flight-deck/data/facts.json'))
course = [c for c in json.load(open(f'{ROOT}/flight-deck/data/course.json')) if c['variant'] == 'both']
lessons = {l['id']: l for l in json.load(open(f'{ROOT}/flight-deck/data/lessons.json'))}
tasks = json.load(open(f'{ROOT}/flight-deck/data/panel_tasks.json'))
e = lambda s: html.escape(str(s or ''))
SYS = {'engine': 'Engine', 'pitot': 'Pitot / Static System', 'press': 'Pressurisation and Air Conditioning', 'fuel': 'Fuel System'}
FMT = {'value': 'Numbers and limits (fill the gap)', 'logic': 'Switches, lights and valves', 'order': 'Steps in order (drag into order)', 'mel': 'MEL dispatch conditions and crew procedure', 'desc': 'How it works (complete the sentence)'}
src = lambda p: f"{p['manual']}{' ' + p['variant'].upper() if p.get('variant') else ''} {p['ref']}"

fcom = [x for x in cov if x['manual'] == 'FCOM']
n_scope = sum(x['sentences'] for x in cov if x['manual'] != 'MEL')
n_before = sum(x['covered'] for x in cov)
n_tail = sum(x['tailSpecific'] for x in cov)
st = collections.Counter(p['state'] for p in plan)
fm = collections.Counter(f['fmt'] for f in facts)

def units_table(c):
    rows = []
    for p in c['parts']:
        for u in p['units']:
            if not u.get('facts') and not u.get('tasks'): continue
            fs = [f for f in facts if f['id'] in set(u.get('facts', []))]
            k = collections.Counter(f['fmt'] for f in fs)
            rows.append(f"<tr><td>{e(p['title'])}</td><td>{e(u['title'])}</td><td class=n>{len(fs)}</td><td class=n>{k['value']}</td><td class=n>{k['logic']}</td><td class=n>{k['order']}</td><td class=n>{k['mel']}</td><td class=n>{k['desc']}</td><td class=n>{len(u.get('tasks', []))}</td></tr>")
    return f"<div class=scroll><table><thead><tr><th>Part</th><th>Unit</th><th>Facts</th><th>Numbers</th><th>Logic</th><th>Order</th><th>MEL</th><th>How it works</th><th>Panel tasks</th></tr></thead><tbody>{''.join(rows)}</tbody></table></div>"

ex = [p for p in plan if p['state'] == 'explained']
rm = [p for p in plan if p['state'] == 'removed']
ex_rows = ''.join(f"<tr><td class=w>{e(p['text'])}</td><td>{e(src(p))}</td><td>{e(p['lesson'])} · {e(lessons[p['lesson']]['title'])}</td><td class=n>{round(p['match'] * 100)}%</td></tr>" for p in ex)
rm_rows = ''.join(f"<tr><td class=w>{e(p['text'])}</td><td>{e(src(p))}</td><td class=w>{e(p['reason'])}</td></tr>" for p in rm)
pt_rows = ''.join(f"<tr><td>{e(t.get('lesson') or 'QRH: ' + t.get('qrh', ''))}</td><td class=w>{e(t['task'])}</td><td>{e(', '.join(v.upper() for v in t['variants']))}</td><td class=w>{e('; '.join(sorted({src(q['src']) for q in t['quotes']})))}</td></tr>" for t in tasks)

out = f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Flight Deck coverage</title>
<link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;700&family=B612:wght@700&family=B612+Mono:wght@700&display=swap" rel="stylesheet">
<style>
:root{{color-scheme:light dark;--bg:light-dark(#DCE0E3,#0A0C0E);--card:light-dark(#F4F5F6,#16191C);--ink:light-dark(#14181B,#F1F4F6);--mute:light-dark(#56616A,#A9B3BA);--line:light-dark(#C3C9CD,#262B30);--panel:light-dark(#6B7277,#3E4448);--grn:light-dark(#1FA855,#33E06A);--blu:light-dark(#1f6fd1,#5CA8FF)}}
*{{box-sizing:border-box;min-width:0}}body{{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Atkinson Hyperlegible Next",system-ui,sans-serif}}
.w0{{max-width:1100px;margin:0 auto;padding:28px 16px 60px}}h1{{font:700 34px/1.1 B612,sans-serif;margin:0 0 8px;text-wrap:balance}}h2{{font:700 18px B612,sans-serif;margin:34px 0 8px}}h3{{font:700 15px B612,sans-serif;margin:22px 0 6px}}
.k{{font:700 12px "B612 Mono",monospace;letter-spacing:.1em;text-transform:uppercase;color:var(--mute)}}p{{max-width:75ch}}
.hero{{background:var(--panel);color:#fff;border-radius:4px;padding:18px;margin:18px 0;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px}}
.hero b{{display:block;font:700 30px "B612 Mono",monospace}}.hero span{{font-size:13px;opacity:.85}}
.bar{{height:14px;border-radius:2px;background:rgba(255,255,255,.25);overflow:hidden;grid-column:1/-1;display:flex}}.bar i{{display:block;height:100%}}
.scroll{{overflow-x:auto}}table{{border-collapse:collapse;width:100%;background:var(--card);border-radius:4px;font-size:14px}}th,td{{padding:7px 10px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap;vertical-align:top}}td.w{{white-space:normal;min-width:260px}}
th{{font:700 11px "B612 Mono",monospace;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}}td.n{{text-align:right;font-variant-numeric:tabular-nums}}
ul{{padding-left:20px}}li{{margin:4px 0}}details{{margin:10px 0}}summary{{cursor:pointer;font-weight:700;padding:8px 0}}
</style></head><body><div class=w0>
<div class=k>Flight Deck · FSTD cycle coverage audit · NG and MAX</div>
<h1>Every in-scope manual sentence has a place, and the build proves it</h1>
<p>Each sentence of the source manuals for the four cycle systems now has one of three decisions. <b>Taught</b>: a card, attached to the lesson or topic unit it belongs to, in the format that suits it. <b>Explained by a lesson</b>: a lesson already teaches it in other words; every content word and every number of the sentence is in that lesson. <b>Removed</b>: a heading, bulletin administration, or text about another aircraft system that a shared page put in scope. Every explained and removed sentence is listed below so you can check each one. The build fails if any sentence has no decision, if a taught sentence has no card, or if a card is not in a unit.</p>
<div class=hero><div><b>{n_scope}</b><span>sentences in scope (FCOM, FCTM, OMA)</span></div><div><b>{n_before}</b><span>taught word for word by lessons, lights and checklists</span></div><div><b>{len(facts)}</b><span>cards from the other sentences and the {sum(1 for p in plan if p['manual'] == 'MEL')} MEL items (MAX and NG merged where identical)</span></div><div><b>{st['explained']}</b><span>explained by a lesson in other words</span></div><div><b>{st['removed']}</b><span>removed, each with a reason</span></div><div><b>{len(tasks)}</b><span>panel tasks on the 3D panels</span></div>
<div class=bar><i style="width:{100 * st['taught'] / len(plan):.1f}%;background:var(--grn)"></i><i style="width:{100 * st['explained'] / len(plan):.1f}%;background:#fff"></i><i style="width:{100 * st['removed'] / len(plan):.1f}%;background:#ffb4a8"></i></div></div>
<p class=k>{n_tail} tail-specific sentences (registration effectivity) are not taught, by your rule.</p>

<h2>How each kind of fact is taught</h2>
<div class=scroll><table><thead><tr><th>Kind</th><th>Cards</th><th>Format</th></tr></thead><tbody>
<tr><td>Numbers and limits</td><td class=n>{fm['value']}</td><td>Fill the gap with the number and unit; drilled at the end of the unit, then spaced reviews</td></tr>
<tr><td>Switches, lights and valves</td><td class=n>{fm['logic']}</td><td>Fill the gap or complete the sentence; plus {len(tasks)} panel tasks where you set the 3D panel so a condition is true</td></tr>
<tr><td>Steps in order</td><td class=n>{fm['order']}</td><td>Drag into order. Only one clean run of steps is left outside the QRH checklists, which already have order drills</td></tr>
<tr><td>MEL</td><td class=n>{fm['mel']}</td><td>Pick the dispatch conditions or the crew procedure (O) for the item</td></tr>
<tr><td>How it works</td><td class=n>{fm['desc']}</td><td>Complete the sentence (the wrong endings come from other sentences of the same manual and system)</td></tr>
</tbody></table></div>
<p>When you finish a unit you get its most important facts (numbers and limits first, then logic). Its other facts come in Today, at least 10 a day, more when the sim date needs it. Each finished unit in Learn also has a button for 10 more.</p>

<h2>Where the facts are, unit by unit</h2>
{''.join(f"<details><summary>{e(SYS[c['key']])} · {sum(len(u.get('facts', [])) for p in c['parts'] for u in p['units'])} facts</summary>{units_table(c)}</details>" for c in course)}

<h2>Panel tasks</h2>
<div class=scroll><table><thead><tr><th>Lesson</th><th>Task</th><th>Type</th><th>FCOM source</th></tr></thead><tbody>{pt_rows}</tbody></table></div>

<h2>Explained by a lesson ({len(ex)})</h2>
<p>Not a separate card: the lesson named teaches it. Match is the share of the sentence's content words that are in the lesson; every number must match.</p>
<div class=scroll><table><thead><tr><th>Sentence</th><th>Source</th><th>Lesson</th><th>Match</th></tr></thead><tbody>{ex_rows}</tbody></table></div>

<h2>Removed ({len(rm)})</h2>
<div class=scroll><table><thead><tr><th>Sentence</th><th>Source</th><th>Reason</th></tr></thead><tbody>{rm_rows}</tbody></table></div>

<h2>What is out of scope, and why</h2><ul>
<li>APU system pages (FCOM 7.30, APU controls, APU QRH checklists): the APU is not a cycle system. APU bleed limits are taught under air systems.</li>
<li>Window heat and wing anti-ice: not cycle systems. Probe heat is taught.</li>
<li>Flight instrument pages that are not air data (attitude, FMA, map displays), FMC chapter 11.</li>
<li>Labels on schematic diagrams: they are not sentences. The parts they name are taught through the lessons, schematics and 3D panels.</li>
<li>Performance tables (PI, PD) as numbers: the QRH Airspeed Unreliable checklist and the FCTM text on using the tables are taught.</li>
<li>Sentences tied to registrations or production line numbers. The NG MEL, as you asked.</li></ul>
<p class=k>Generated by tools/make_coverage_page.py from content/verified/facts/plan.json · checked by tools/build_content.py --src</p>
</div></body></html>'''
open(sys.argv[1], 'w').write(out)
print('ok', len(plan), dict(st))
