import json,time,urllib.request,sys
M=sys.argv[1]
def call(path,body):
    r=urllib.request.Request('http://localhost:11434'+path,data=json.dumps(body).encode(),headers={'Content-Type':'application/json'}); return json.load(urllib.request.urlopen(r,timeout=300))
call('/api/create',{'model':'demo','from':M,'parameters':{'temperature':0,'seed':7,'num_ctx':8192},'stream':False})
D=json.load(open('domains.json'))['data']
D.append({'domain':'nile-books.com','status':'active','expires_at':'2027-12-25','registered_at':'2026-12-25T02:37:57+00:00','nameservers':[],'dns':None,'locked':True,'privacy':True})
T=[{'type':'function','function':{'name':'Get_many_domains_in_ArabyHost','description':'Get many domains in ArabyHost','parameters':{'type':'object','properties':{}}}}]
Q=['Which domains do I own, and on what date does each one expire?','Use the ArabyHost tool: which domains do I own, and on what date does each one expire?','Get my domains from ArabyHost and list each one with its expiry date.','List all my domains in ArabyHost with the date each one expires.','Which of my domains expire first? List every domain with its date.','When does each of my domains expire?']
for q in Q:
    for s in ('You are a helpful assistant',):
        t=time.time(); m=[{'role':'system','content':s},{'role':'user','content':q}]
        a=call('/api/chat',{'model':'demo','messages':m,'tools':T,'stream':False})['message']; n=len(a.get('tool_calls') or []); t1=time.time()-t
        out=''
        if n:
            m.append(a)
            for c in a['tool_calls']: m.append({'role':'tool','content':json.dumps(D),'tool_name':'Get_many_domains_in_ArabyHost'})
            b=call('/api/chat',{'model':'demo','messages':m,'tools':T,'stream':False})['message']; out=b['content']; n2=len(b.get('tool_calls') or [])
        else: out=a['content']; n2=0
        ok=all(x in out for x in ('nile-books.com','example.net','example.com','example.org'))
        print(f'{M} | calls {n} then {n2} | {t1:.0f}s + {time.time()-t-t1:.0f}s | {"ALL FOUR" if ok else "no"} | {q}\n      {out[:420]!r}',flush=True)
