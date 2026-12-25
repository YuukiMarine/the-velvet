#!/bin/bash
# 用法：bash .handoff/restore.sh <新的临时目录>
# 解开截图与走查工具，把里面写死的旧路径换成新路径。随后按提示起开发服务器。
set -e
[ -n "$1" ] || { echo "用法：bash .handoff/restore.sh <新的临时目录>"; exit 1; }
R="$(cd "$(dirname "$0")/.." && pwd)"; mkdir -p "$1"; N="$(cd "$1" && pwd)"
tar xzf "$R/.handoff/tools.tar.gz" -C "$N"
cp -r "$R/.handoff/decision" "$N/dec"; mkdir -p "$N/shots" "$N/log" "$N/tsinfo"
grep -rlIE '/tmp/claude-0/s/981921024762/scratchpad|/home/user/the-velvet' "$N" --include='*.js' --include='*.cjs' --include='*.mjs' --include='*.ts' --include='*.tsx' --include='*.py' --include='*.sh' \
  | xargs -r sed -i "s#/tmp/claude-0/s/981921024762/scratchpad#$N#g; s#/home/user/the-velvet#$R#g"
# 对照用的两份源码：主分支合并点、我动工之前
mkdir -p "$N/mainsrc" "$N/basesrc"
git -C "$R" archive 2b9f955 src 2>/dev/null | tar x -C "$N/mainsrc" || echo "缺 2b9f955：先 git fetch origin main，或 git fetch --unshallow"
git -C "$R" archive 7a3f86e src 2>/dev/null | tar x -C "$N/basesrc" || echo "缺 7a3f86e：先 git fetch --unshallow"
echo "好了：$N"
echo "起服务器：cd $R && (setsid nohup node node_modules/.bin/vite --port 5190 --strictPort > $N/dev2.log 2>&1 & echo \$! > $N/dev2.pid)"
echo "试一张：cd $N && node mnt.cjs try blue \"a=go:dashboard>rich:full\"   → shots/try-blue-a.png"
