#!/bin/bash
# snap.sh: program changes of the unfinished work trees as patches in sha3d/wip, new data files at their final place
R=/home/user/Calc; WIP=$R/sha3d/wip; S=/tmp/claude-0/s/741707490368/scratchpad; mkdir -p "$WIP"
snap(){ cd "$2" || return; local I="$S/idx.$1.$$"; export GIT_INDEX_FILE="$I"; git read-tree "$3"; git add -A -- sha3d ':!sha3d/out' ':!sha3d/refs' ':!sha3d/*.whl' 2>/dev/null
  local BIN=(':!*.webp' ':!*.sfom' ':!*.bin' ':!*.jpg' ':!*.png'); git diff --cached "$3" -- sha3d "${BIN[@]}" > "$WIP/$1.patch"
  for f in $(git diff --cached --name-only --diff-filter=A "$3" -- sha3d | grep -E '\.(webp|sfom|bin|jpg|png)$'); do mkdir -p "$(dirname "$R/$f")"; cmp -s "$f" "$R/$f" || { cp "$f" "$R/$f"; echo "  new file $f"; }; done
  for f in $(git diff --cached --name-only --diff-filter=M "$3" -- sha3d | grep -E '\.(webp|sfom|bin|jpg|png)$'); do mkdir -p "$WIP/$1"; cmp -s "$f" "$WIP/$1/$(basename "$f")" || cp "$f" "$WIP/$1/"; echo "  changed table or picture kept in wip/$1/: $f"; done
  echo "$1: $(git diff --cached --name-only "$3" -- sha3d | wc -l) files, patch $(stat -c %s "$WIP/$1.patch") bytes"; unset GIT_INDEX_FILE; }
snap repair_round /home/user/calc-fix 163b2770
snap cockpit /home/user/calc-ck b10669cc
[ -n "$NOTAIL" ] || snap tail $S/merge_fin c7059dd
