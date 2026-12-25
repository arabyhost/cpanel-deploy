#!/bin/bash
# Runs the applet inside a real Cinnamon desktop on a virtual screen. Usage: desktop.sh <uuid> <out folder>
U=$1; O=$2; mkdir -p "$O"; export HOME_OUT=$O
mkdir -p ~/.local/share/cinnamon/applets; cp -r "$U/files/$U" ~/.local/share/cinnamon/applets/
export XDG_SESSION_TYPE=x11 XDG_CURRENT_DESKTOP=X-Cinnamon LIBGL_ALWAYS_SOFTWARE=1 LANG=${DESK_LANG:-en_US.UTF-8} LANGUAGE=
gsettings set org.cinnamon enabled-applets "['panel1:left:0:menu@cinnamon.org:0', 'panel1:right:0:$U:1', 'panel1:right:1:calendar@cinnamon.org:2']"
gsettings set org.cinnamon.desktop.background picture-options none
gsettings set org.cinnamon.desktop.background primary-color '#3b4a54'
cinnamon > "$O/cinnamon.log" 2>&1 &
ev() { gdbus call --session --dest org.Cinnamon --object-path /org/Cinnamon --method org.Cinnamon.Eval "$1"; }
for i in $(seq 40); do sleep 1; ev '1+1' 2>/dev/null | grep -q 2 && READY=1 && break; done
[ -n "$READY" ] || { echo 'Cinnamon did not start'; tail -40 "$O/cinnamon.log"; exit 1; }
echo "Cinnamon $(cinnamon --version) ready after ${i}s"; sleep 4
A="imports.ui.appletManager.getRunningInstancesForUuid('$U')[0]"
echo "running: $(ev "String(!!$A)")"
shot() { import -window root "$O/$1.png"; }
. ci/steps.sh
echo "--- errors of the applet"; grep -n -i "$U\|JS ERROR\|cjs-critical" "$O/cinnamon.log" | grep -v "Loaded applet" | head -20
kill %1
