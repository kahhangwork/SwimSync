import json,re,collections,sys,hashlib
D=sys.argv[1]
R=[json.loads(l) for l in open(D+'/comments.jsonl')]
# contiguous comment blocks per file
blocks=[];cur=None
for r in R:
    if r['kind']!='prose': continue
    if cur and cur['file']==r['file'] and r['line']==cur['end']+1:
        cur['lines'].append(r); cur['end']=r['line']
    else:
        cur={'file':r['file'],'folder':r['folder'],'start':r['line'],'end':r['line'],'lines':[r]}; blocks.append(cur)
for b in blocks:
    b['text']=' '.join(x['text'] for x in b['lines'])
    b['fence_lines']=sum(1 for x in b['lines'] if x['fence'] or x['cites'])
    b['cites']=sorted({c for x in b['lines'] for c in x['cites']})
    b['keys']=[x['key'] for x in b['lines'] if x['fence'] or x['cites']]
    b['bkey']=b['file']+'#'+hashlib.sha1(re.sub(r'\s+',' ',b['text']).lower().encode()).hexdigest()[:10]
    del b['lines']
FB=[b for b in blocks if b['fence_lines']]
print('prose blocks',len(blocks),'fence blocks',len(FB),'fence lines',sum(b['fence_lines'] for b in FB),'cited blocks',sum(1 for b in FB if b['cites']))
json.dump(FB,open(D+'/fence_blocks.json','w'))
