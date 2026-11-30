#!/usr/bin/env python3
"""Sync QRH refs with parsed checklists and rebuild the current FSTD cycle lists."""
import json, os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); C = f'{R}/content'
q = json.load(open(f'{C}/verified/refs/qrh.json')); cl = json.load(open(f'{C}/verified/refs/qrh_checklists.json'))
ids = {x['id']: x for x in q}
for k, c in cl.items():
    i = f"qrh.{c['variant']}.{c['ref']}"
    if i not in ids: ids[i] = {'id': i, 'variant': c['variant'], 'ref': c['ref'], 'titles': [c['title']]}; q.append(ids[i])
    elif c['title'].upper() not in [t.upper() for t in ids[i]['titles']]: ids[i]['titles'].append(c['title'])
json.dump(q, open(f'{C}/verified/refs/qrh.json', 'w'), indent=1, ensure_ascii=False)
stories = {}
for f in os.listdir(f'{C}/verified/stories'):
    for s in json.load(open(f'{C}/verified/stories/{f}')): stories.setdefault(f, []).append(s['item'])
mx = {k: c for k, c in cl.items() if c['variant'] == 'max'}
by = lambda p: sorted([k for k, c in mx.items() if p(c)], key=lambda k: [int(x) for x in mx[k]['ref'].split('.')])
T = lambda c: c['title'].upper()
man = stories.get('pressurization.json', [])
cy = {'id': 'cycle-current', 'title': 'FSTD cycle', 'source': 'A2 Normal and abnormal operations of systems', 'variant': 'max', 'systems': [
    {'key': 'engine', 'title': 'Engine', 'ref': 'A2 a', 'checklists': by(lambda c: c['ref'].startswith('7.') and 'APU' not in T(c)) + by(lambda c: c['ref'].startswith('8.') and ('ENGINE' in T(c) or T(c).startswith('L/R'))), 'items': stories.get('z-auto-engine.json', [])},
    {'key': 'pitot', 'title': 'Pitot / Static System', 'ref': 'A2 b', 'checklists': by(lambda c: c['ref'] in ('10.1', '10.14', '10.17', '3.7') or c['ref'] == '10.22' and 'IAS' in T(c)), 'items': stories.get('z-auto-pitot-static.json', [])},
    {'key': 'press', 'title': 'Pressurisation and Air Conditioning', 'ref': 'A2 c', 'checklists': by(lambda c: c['ref'].startswith('2.')), 'items': list(dict.fromkeys(man + stories.get('z-auto-pressurisation-ac.json', [])))},
    {'key': 'fuel', 'title': 'Fuel System', 'ref': 'A2 d', 'checklists': by(lambda c: c['ref'].startswith('12.')), 'items': stories.get('z-auto-fuel.json', [])}]}
for s in cy['systems']:
    s['qrh'] = sorted({'qrh.max.' + mx[k]['ref'] for k in s['checklists']}, key=lambda i: [int(x) for x in i.split('.')[2:]])
json.dump(cy, open(f'{C}/teaching/cycles/current.json', 'w'), indent=1)
print([(s['title'], len(s['checklists']), len(s['items'])) for s in cy['systems']])
