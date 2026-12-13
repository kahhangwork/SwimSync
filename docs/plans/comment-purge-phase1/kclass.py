#!/usr/bin/env python3
"""Keyword-class every UNCITED fence block (cited blocks take their gotcha's family in gen.py)."""
import json, re, sys
D = sys.argv[1]
B = json.load(open(D + '/fence_blocks.json'))
K = [('billing-guard', r'\b(invoice|billing|bill|seal|credit note|package|settle|refund|underbill|overbill|unmarked)'),
     ('sg-date', r'(\bUTC\b|\bSGT\b|toISOString|getHours|getDay|timezone|app_now|app_today|\+08|midnight|todayInSg|toSgDate|Asia/Singapore)'),
     ('grants-rls', r'\b(grant|RLS|policy|policies|privilege|security definer|search_path|service.role|anon)\b'),
     ('driver-wait', r'\b(sleep|waitFor|timeout|force|overlay|flak\w*|settles|untilText|pollUntil)\b'),
     ('rn-web', r'(Alert\.alert|RN-web|react-native-web|useFocusEffect|stays mounted|router\.)'),
     ('twin-sync', r'(TWIN|keep in sync|mirrors?\b|must match|same (rule|logic|shape) as|kept in step)'),
     ('test-proof', r'\b(vacuous\w*|false.green|green for|red without|proven red|revert)\b'),
     ('tenant-scope', r'\b(tenant_id|tenant|cross-tenant)\b'),
     ('null-empty', r'\b(null|undefined|empty|missing)\b'),
     ('ordering', r'\b(before|after|order|first|last)\b')]
for b in B:
    if b['cites']:
        b['kclass'] = 'cited'; continue
    b['kclass'] = next((k for k, rx in K if re.search(rx, b['text'], re.I if k != 'twin-sync' else 0)), 'other')
json.dump(B, open(D + '/fence_blocks.json', 'w'))
