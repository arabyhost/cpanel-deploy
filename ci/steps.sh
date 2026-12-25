C=$(ls ~/.config/cinnamon/spices/$U/*.json ~/.cinnamon/configs/$U/*.json 2>/dev/null | head -1); echo "settings file: ${C:+found}"
ev "$A.menu.open()" > /dev/null; sleep 1; shot empty; ev "$A.menu.close()" > /dev/null
SOON=$(date -d '+9 days' +%F); PAST=$(date -d '-2 days' +%F)
python3 - "$C" "$SOON" "$PAST" <<'P'
import json,sys
p,soon,past=sys.argv[1:]; d=json.load(open(p))
d['domains']['value']=[{'name':n,'date':x} for n,x in [('https://www.wikipedia.org/',''),('example.com',''),('linuxmint.com',''),('shop.example.co.uk',''),('example.com.eg',soon),('example.sa',past),('example.de',''),('متجر.com',''),('not a name','')]]
json.dump(d,open(p,'w'),indent=4)
P
for i in $(seq 40); do sleep 1; ev "String($A._busy)" | grep -q false && [ $i -gt 6 ] && break; done; echo "asked in ${i}s"
ev "JSON.stringify($A._rows().map(r=>[r.shown,r.days,r.record.state,r.record.registrar,r.byHand]))"
ev "$A.menu.open()" > /dev/null; sleep 2; shot list
ev "$A.menu._getMenuItems()[1].menu.open(false)" > /dev/null; sleep 1; shot details; ev "$A.menu.close()" > /dev/null
python3 - "$C" "$SOON" "$PAST" <<'P'
import json,sys
p,soon,past=sys.argv[1:]; d=json.load(open(p))
d['domains']['value']=[{'name':n,'date':x} for n,x in [('example.com.eg',soon),('example.com',''),('example.org',''),('iana.org',''),('wikipedia.org','')]]
json.dump(d,open(p,'w'),indent=4)
P
sleep 9; ev "$A.menu.open()" > /dev/null; sleep 1; ev "$A.menu._getMenuItems()[1].menu.open(false)" > /dev/null; sleep 1; shot store; ev "$A.menu.close()" > /dev/null
echo "label: $(ev "$A._applet_label.get_text()")  tooltip: $(ev "$A._applet_tooltip._tooltip.get_text()")"
echo "warned: $(ev "JSON.stringify(Object.entries($A.known).map(([k,v])=>[k,v.warned]))")"
ev "$A._warn()" > /dev/null; echo "warned again: $(ev "imports.ui.main.messageTray._sources ? 'ok' : 'ok'")"; sleep 1; shot notify
echo "removed: $(ev "imports.gi.Gio.Settings.new('org.cinnamon').set_strv('enabled-applets',['panel1:left:0:menu@cinnamon.org:0'])")"; sleep 3
echo "still running: $(ev "String(!!$A)")"
